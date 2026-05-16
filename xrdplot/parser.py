"""
Парсинг файлов XRD-экспорта. Зависит только от models и colors.
"""
from __future__ import annotations

import logging
from pathlib import Path

import numpy as np

from .colors import color_for, next_color, reset as reset_colors
from .models import (
    BraggAngles,
    PhaseParams,
    RefinementStats,
    ValueWithError,
    XRDData,
)

logger = logging.getLogger(__name__)


# ── внутренние утилиты ────────────────────────────────────────────────────────

def _parse_section(lines: list[str], name: str) -> list[str]:
    inside, result = False, []
    for line in lines:
        s = line.strip()
        if s.startswith("[") and s.endswith("]"):
            if s == f"[{name}]":
                inside = True
                continue
            elif inside:
                break
        elif inside and s:
            result.append(line)
    return result


def _parse_value(raw: str) -> ValueWithError | None:
    """Разбирает строку ``'3.14 +- 0.02'`` в :class:`ValueWithError`.

    Args:
        raw: Строка значения. Допускаются запятые как разделитель десятичных.
            ``'N/A'`` и пустая строка возвращают ``None``.

    Returns:
        :class:`ValueWithError` или ``None``, если разбор невозможен.
    """
    if not raw or raw == "N/A":
        return None
    parts = raw.replace(",", ".").split("+-")
    try:
        val = float(parts[0].strip())
        err = float(parts[1].strip()) if len(parts) > 1 else None
        return ValueWithError(val, err)
    except ValueError:
        return None


# ── публичная функция ─────────────────────────────────────────────────────────

def parse_xrd_file(
    filepath: Path | str,
    assignment_labels: dict[str, str] | None = None,
    color_registry: dict[str, tuple] | None = None,
) -> XRDData:
    """Читает файл экспорта и возвращает структурированный :class:`XRDData`.

    Args:
        filepath: Путь к файлу. Кодировка — ANSI (Windows-1252).
        assignment_labels: Словарь ``{phase_id: display_name}`` для
            переопределения отображаемых имён фаз. Значения могут
            содержать LaTeX (``r'La$_2$O$_3$'``).
        color_registry: Общий изменяемый словарь ``{phase_id: color}``.
            Передайте **один экземпляр** для нескольких файлов, чтобы
            одинаковые фазы получили одинаковые цвета на всех панелях.
            Если ``None``, цветовой цикл сбрасывается и цвета назначаются
            независимо для каждого файла.

    Returns:
        Заполненный :class:`XRDData`. Если данных нет, массивы пустые,
        предупреждение записывается в лог.

    Raises:
        FileNotFoundError: Если файл не найден.
        UnicodeDecodeError: Если файл не является ANSI-текстом.

    Examples:
        Одиночный файл::

            data = parse_xrd_file("sample.txt")
            print(data.stats.Rwp)

        Несколько файлов с общим реестром цветов::

            registry: dict[str, tuple] = {}
            d1 = parse_xrd_file("a.txt", color_registry=registry)
            d2 = parse_xrd_file("b.txt", color_registry=registry)
            # одинаковые фазы → одинаковые цвета в d1 и d2
    """
    filepath = Path(filepath)
    content = filepath.read_text(encoding="ansi")
    lines = content.split("\n")

    # ── глобальные параметры ──────────────────────────────────────────────────
    stats_kv: dict[str, ValueWithError] = {}
    for line in _parse_section(lines, "GLOBAL_PARAMETERS"):
        if ":" in line:
            parts = line.split(":", 1)
            k = parts[0]
            v = parts[1]
            parsed = _parse_value(v.strip())
            if parsed is not None:
                stats_kv[k.strip()] = parsed

    stats = RefinementStats(
        Rwp=stats_kv.get("Rwp"),
        Rp=stats_kv.get("Rp"),
        Rexp=stats_kv.get("Rexp"),
        GOF=stats_kv.get("GOF"),
    )

    # ── фазы ──────────────────────────────────────────────────────────────────
    phase_params: dict[str, PhaseParams] = {}
    phases_lines = _parse_section(lines, "PHASES")
    if phases_lines:
        headers = phases_lines[0].split("\t")
        for line in phases_lines[1:]:
            row = dict(zip(headers, line.split("\t")))
            name = row.get("Title", "").strip()
            if not name:
                continue
            kv: dict[str, ValueWithError] = {}
            for key in ("RBragg", "a", "b", "c", "Volume", "Weight_Percentage"):
                p = _parse_value(row.get(key, "").strip())
                if p is not None:
                    kv[key] = p
            phase_params[name] = PhaseParams(
                RBragg=kv.get("RBragg"),
                a=kv.get("a"),
                b=kv.get("b"),
                c=kv.get("c"),
                Volume=kv.get("Volume"),
                Weight_Percentage=kv.get("Weight_Percentage"),
                SpaceGroup=row.get("SpaceGroup", "").strip() or None,
            )

    # ── точки данных ──────────────────────────────────────────────────────────
    positions, observed, calculated, background = [], [], [], []
    data_lines = _parse_section(lines, "DATA_POINTS")
    if data_lines:
        h = data_lines[0].split("\t")
        pi = h.index("Position")
        oi = h.index("Observed")
        ci = h.index("Calculated")
        bi = h.index("Background") if "Background" in h else None
        for line in data_lines[1:]:
            parts = line.split("\t")
            if len(parts) > max(pi, oi, ci):
                try:
                    positions.append(float(parts[pi].replace(",", ".")))
                    observed.append(float(parts[oi].replace(",", ".")))
                    calculated.append(float(parts[ci].replace(",", ".")))
                    background.append(
                        float(parts[bi].replace(",", ".")) if bi is not None else 0.0
                    )
                except (ValueError, IndexError) as exc:
                    logger.debug("Bad data line: %s — %s", line.strip(), exc)

    # ── пики / рефлексы ───────────────────────────────────────────────────────
    peaks_by_assignment: dict[str, list[float]] = {}
    peaks_lines = _parse_section(lines, "PEAKS")
    if peaks_lines:
        h = peaks_lines[0].split("\t")
        pp = h.index("Position")
        pa = h.index("Assignment")
        for line in peaks_lines[1:]:
            parts = line.split("\t")
            if len(parts) > max(pp, pa):
                try:
                    pos = float(parts[pp].replace(",", "."))
                    assign = parts[pa].strip()
                    peaks_by_assignment.setdefault(assign, []).append(pos)
                except ValueError as exc:
                    logger.debug("Bad peak line: %s — %s", line.strip(), exc)

    # ── BraggAngles ───────────────────────────────────────────────────────────
    if color_registry is None:
        reset_colors()

    bragg_series: list[BraggAngles] = []
    for assignment, angles in peaks_by_assignment.items():
        label = (assignment_labels or {}).get(assignment, assignment)
        weight = (phase_params.get(assignment) or PhaseParams()).Weight_Percentage
        if weight is not None:
            label = rf"{label} $-$ {weight.to_compact()}%"

        color = (
            color_for(assignment, color_registry)
            if color_registry is not None
            else next_color()
        )
        bragg_series.append(
            BraggAngles(
                angles=np.array(angles),
                assignment=label,
                color=color,
                hkl=np.full(len(angles), np.nan),
                phase_id=assignment,
            )
        )

    if not positions:
        logger.warning("No data points in %s", filepath)

    return XRDData(
        x=np.array(positions),
        i_obs=np.array(observed),
        i_calc=np.array(calculated),
        i_bkg=np.array(background),
        bragg_series=bragg_series,
        stats=stats,
        phase_params=phase_params,
    )
