"""
Парсинг текстовых файлов экспорта XRD-данных.
"""
from __future__ import annotations

import logging
from pathlib import Path

import numpy as np

from .colors import color_for, next_color, reset as reset_colors
from .models import (
    BraggAngles,
    PhaseParams,
    PhaseStyle,
    RefinementStats,
    ValueWithError,
    XRDData,
)

logger = logging.getLogger(__name__)


def _parse_section(lines: list[str], name: str) -> list[str]:
    inside, result = False, []
    for line in lines:
        s = line.strip()
        if s.startswith('[') and s.endswith(']'):
            if s == f'[{name}]':
                inside = True
                continue
            elif inside:
                break
        elif inside and s:
            result.append(line)
    return result


def _parse_value(raw: str) -> ValueWithError | None:
    if not raw or raw == 'N/A':
        return None
    parts = raw.replace(',', '.').split('+-')
    try:
        val = float(parts[0].strip())
        err = float(parts[1].strip()) if len(parts) > 1 else None
        return ValueWithError(val, err)
    except ValueError:
        return None


def parse_xrd_file(
    filepath: Path | str,
    pretty_names: dict[str, PhaseStyle] | None = None,
    color_registry: dict[str, tuple | str] | None = None,
    show_weight: bool = True,
) -> XRDData:
    """Читает файл экспорта и возвращает :class:`~xrdplot.models.XRDData`.

    Args:
        filepath:      Путь к файлу (кодировка ANSI).
        pretty_names:  Словарь ``{phase_id: PhaseStyle}`` — переопределение
                       имени и/или цвета фазы. Ключи совпадают с полем
                       ``Assignment`` в секции ``[PEAKS]`` файла.
        color_registry: Общий изменяемый словарь ``{phase_id: color}``.
                        Передайте один экземпляр для нескольких файлов,
                        чтобы одинаковые фазы получили одинаковые цвета.
                        ``None`` → цветовой цикл сбрасывается.
        show_weight:   Глобальный дефолт — показывать ли массовую долю.
                       Переопределяется полем ``PhaseStyle.show_weight``.

    Returns:
        Заполненный :class:`~xrdplot.models.XRDData`.

    Raises:
        FileNotFoundError: Файл не найден.
        UnicodeDecodeError: Файл не является ANSI-текстом.
    """
    filepath = Path(filepath)
    lines = filepath.read_text(encoding='ansi').split('\n')

    # ── глобальные параметры ──────────────────────────────────────────────
    stats_kv: dict[str, ValueWithError] = {}
    for line in _parse_section(lines, 'GLOBAL_PARAMETERS'):
        if ':' in line:
            k, v = line.split(':', 1)
            p = _parse_value(v.strip())
            if p is not None:
                stats_kv[k.strip()] = p

    stats = RefinementStats(
        Rwp=stats_kv.get('Rwp'),
        Rp=stats_kv.get('Rp'),
        Rexp=stats_kv.get('Rexp'),
        GOF=stats_kv.get('GOF'),
    )

    # ── фазы ─────────────────────────────────────────────────────────────
    phase_params: dict[str, PhaseParams] = {}
    phases_lines = _parse_section(lines, 'PHASES')
    if phases_lines:
        headers = phases_lines[0].split('\t')
        for line in phases_lines[1:]:
            row = dict(zip(headers, line.split('\t')))
            name = row.get('Title', '').strip()
            if not name:
                continue
            kv: dict[str, ValueWithError] = {}
            for key in ('RBragg', 'a', 'b', 'c', 'Volume', 'Weight_Percentage'):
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

    # ── точки данных ──────────────────────────────────────────────────────
    positions, observed, calculated, background = [], [], [], []
    data_lines = _parse_section(lines, 'DATA_POINTS')
    if data_lines:
        h = data_lines[0].split('\t')
        pi = h.index('Position')
        oi = h.index('Observed')
        ci = h.index('Calculated')
        bi = h.index('Background') if 'Background' in h else None
        for line in data_lines[1:]:
            parts = line.split('\t')
            if len(parts) > max(pi, oi, ci):
                try:
                    positions.append(float(parts[pi].replace(',', '.')))
                    observed.append(float(parts[oi].replace(',', '.')))
                    calculated.append(float(parts[ci].replace(',', '.')))
                    background.append(
                        float(parts[bi].replace(',', '.')) if bi is not None else 0.0
                    )
                except (ValueError, IndexError) as exc:
                    logger.debug('Bad data line: %s — %s', line.strip(), exc)

    # ── пики ──────────────────────────────────────────────────────────────
    peaks_by_phase: dict[str, list[float]] = {}
    peaks_lines = _parse_section(lines, 'PEAKS')
    if peaks_lines:
        h = peaks_lines[0].split('\t')
        pp = h.index('Position')
        pa = h.index('Assignment')
        for line in peaks_lines[1:]:
            parts = line.split('\t')
            if len(parts) > max(pp, pa):
                try:
                    pos = float(parts[pp].replace(',', '.'))
                    assign = parts[pa].strip()
                    peaks_by_phase.setdefault(assign, []).append(pos)
                except ValueError as exc:
                    logger.debug('Bad peak line: %s — %s', line.strip(), exc)

    # ── BraggAngles ───────────────────────────────────────────────────────
    if color_registry is None:
        reset_colors()

    bragg_series: list[BraggAngles] = []
    for phase_id, angles in peaks_by_phase.items():
        style = (pretty_names or {}).get(phase_id, PhaseStyle())

        label = style.label if style.label is not None else phase_id

        # show_weight: PhaseStyle перекрывает глобальный параметр
        effective_show_weight = style.show_weight if style.show_weight is not None else show_weight
        if effective_show_weight:
            weight = (phase_params.get(phase_id) or PhaseParams()).Weight_Percentage
            if weight is not None:
                label = rf'{label} $-$ {weight.to_compact()}%'

        if style.color is not None:
            color: tuple | str = style.color
            if color_registry is not None:
                color_registry[phase_id] = color
        elif color_registry is not None:
            color = color_for(phase_id, color_registry)
        else:
            color = next_color()

        bragg_series.append(BraggAngles(
            angles=np.array(angles),
            assignment=label,
            color=color,
            hkl=np.full(len(angles), np.nan),
            phase_id=phase_id,
        ))

    if not positions:
        logger.warning('No data points in %s', filepath)

    return XRDData(
        x=np.array(positions),
        i_obs=np.array(observed),
        i_calc=np.array(calculated),
        i_bkg=np.array(background),
        bragg_series=bragg_series,
        stats=stats,
        phase_params=phase_params,
    )
