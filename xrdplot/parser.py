"""
Парсинг текстовых файлов экспорта XRD-данных.
"""

from __future__ import annotations

import io
import logging
from dataclasses import replace
from pathlib import Path

import numpy as np

from xrdplot.formula import empirical_formula, parse_formula
from xrdplot.hpf_parser import infer_formula_units_z
from xrdplot.models import (
    Diffractogram,
    LabelSource,
    Phase,
    PhaseParams,
    RefinementStats,
    ValueWithError,
)

logger = logging.getLogger(__name__)


def _to_float(s: str) -> float:
    """Безопасно переводит строку в float, заменяя запятую на точку."""
    return float(s.replace(",", "."))


def _parse_cell_formula_counts(formula_str: str) -> dict[str, float]:
    """Извлекает словарь {элемент: число_атомов_в_ячейке} из строки Formula экспорта HSP."""
    return {term.element: term.count for term in parse_formula(formula_str)}


def _parse_section(lines: list[str], name: str) -> list[str]:
    inside, result = False, []
    for line in lines:
        s = line.strip()
        if s.startswith("[") and s.endswith("]"):
            if s == f"[{name}]":
                inside = True
                continue
            if inside:
                break
        elif inside and s:
            result.append(line)
    return result


def _parse_value(raw: str) -> ValueWithError | None:
    if not raw or raw == "N/A":
        return None
    pieces = raw.replace(",", ".").partition("+-")
    main_text, _separator, error_text = pieces
    try:
        val = float(main_text.strip())
        err = float(error_text.strip()) if error_text else None
        return ValueWithError(val, err)
    except ValueError:
        return None


def _renormalize_weights(phase_params: dict[str, PhaseParams]) -> dict[str, PhaseParams]:
    """Перенормирует весовые доли фаз к 100%.

    Если сумма весовых долей заметно отличается от 100%, все значения
    и их погрешности масштабируются одним коэффициентом ``scale = 100 / sum``.
    Это гарантирует, что сумма всегда равна 100% и относительные
    соотношения между фазами сохраняются.

    Args:
        phase_params: Словарь ``{phase_id: PhaseParams}`` до нормировки.

    Returns:
        Новый словарь с пересчитанными ``Weight_Percentage``.
    """
    weights = {pid: p.Weight_Percentage for pid, p in phase_params.items() if p.Weight_Percentage is not None}
    if not weights:
        return phase_params

    total = sum(w.value for w in weights.values())
    if total == 0.0 or abs(total - 100.0) < 0.05:
        # Нормировка не нужна
        return phase_params

    scale = 100.0 / total
    result: dict[str, PhaseParams] = {}
    for pid, p in phase_params.items():
        if p.Weight_Percentage is not None:
            w = p.Weight_Percentage
            new_err = w.error * scale if w.error is not None else None
            new_w = ValueWithError(w.value * scale, new_err)
            result[pid] = replace(p, Weight_Percentage=new_w)
        else:
            result[pid] = p
    return result


def parse_hsp_export(
    filepath: Path | str,
    pretty_names: dict[str, str] | None = None,
    title: str | None = None,
) -> Diffractogram:
    """Читает файл экспорта HighScore Plus и возвращает :class:`~xrdplot.models.Diffractogram`.

    Args:
        filepath:      Путь к файлу (кодировка ANSI).
        pretty_names:  Словарь ``{phase_id: label}``.
        title:         Заголовок панели на графике.
    """
    filepath = Path(filepath)
    lines = filepath.read_text(encoding="ansi").split("\n")

    # ── глобальные параметры ──────────────────────────────────────────────
    stats_kv: dict[str, ValueWithError] = {}
    for line in _parse_section(lines, "GLOBAL_PARAMETERS"):
        if ":" in line:
            pieces = line.partition(":")
            k, _colon, v = pieces
            p = _parse_value(v.strip())
            if p is not None:
                stats_kv[k.strip()] = p

    stats = RefinementStats(
        Rwp=stats_kv.get("Rwp"),
        Rp=stats_kv.get("Rp"),
        Rexp=stats_kv.get("Rexp"),
        GOF=stats_kv.get("GOF"),
    )

    # ── фазы ─────────────────────────────────────────────────────────────
    phase_params: dict[str, PhaseParams] = {}
    phases_lines = _parse_section(lines, "PHASES")
    if phases_lines:
        header_line, *phase_rows = phases_lines
        headers = header_line.split("\t")
        for line in phase_rows:
            row = dict(zip(headers, line.split("\t"), strict=False))
            name = row.get("Title", "").strip()
            if not name:
                continue
            raw_formula = row.get("Formula") or row.get("Chemical Formula", "")
            chemical_formula = empirical_formula(raw_formula)
            if chemical_formula is None:
                logger.warning("Phase %s: chemical formula unavailable; using fallback label", name)
            kv: dict[str, ValueWithError] = {}
            for key in (
                "RBragg",
                "a",
                "b",
                "c",
                "alpha",
                "beta",
                "gamma",
                "Volume",
                "Weight_Percentage",
                "FormulaMass",
            ):
                p = _parse_value(row.get(key, "").strip())
                if p is not None:
                    kv[key] = p

            formula_mass = kv.get("FormulaMass")
            if formula_mass is not None:
                z_units = infer_formula_units_z(_parse_cell_formula_counts(raw_formula))
                if z_units > 1:
                    fm_err = formula_mass.error / z_units if formula_mass.error is not None else None
                    formula_mass = ValueWithError(formula_mass.value / z_units, fm_err)

            params = PhaseParams(
                RBragg=kv.get("RBragg"),
                a=kv.get("a"),
                b=kv.get("b"),
                c=kv.get("c"),
                alpha=kv.get("alpha"),
                beta=kv.get("beta"),
                gamma=kv.get("gamma"),
                Volume=kv.get("Volume"),
                Weight_Percentage=kv.get("Weight_Percentage"),
                FormulaMass=formula_mass,
                SpaceGroup=row.get("SpaceGroup", "").strip() or None,
                chemical_formula=chemical_formula,
            )

            # Пересчитываем объем по методике IUCr, если есть все параметры
            refined_vol = params.get_volume_with_error()
            if refined_vol:
                params = replace(params, Volume=refined_vol)

            phase_params[name] = params

    # ── перенормировка весовых долей к 100% ───────────────────────────────
    phase_params = _renormalize_weights(phase_params)

    # ── точки данных ──────────────────────────────────────────────────────
    data_lines = _parse_section(lines, "DATA_POINTS")
    if data_lines:
        header_line, *data_rows = data_lines
        h = header_line.split("\t")
        pi = h.index("Position")
        oi = h.index("Observed")
        ci = h.index("Calculated")
        bi = h.index("Background") if "Background" in h else None
        ei = h.index("ObservedESD") if "ObservedESD" in h else None
        # Колонка ESD необязательна: её пишет только скрипт экспорта начиная со
        # схемы 2.1, и только тогда, когда σ есть у всех точек. Старые файлы её не
        # содержат, и тогда σ не выдумывается.
        wanted = [column for column in (pi, oi, ci, bi, ei) if column is not None]

        try:
            raw_block = "\n".join(data_rows).replace(",", ".")
            arr = np.loadtxt(io.StringIO(raw_block), delimiter="\t", usecols=tuple(wanted), unpack=True)
            if arr.ndim == 1:
                arr = arr.reshape(-1, 1)
            loaded = {column: arr[index] for index, column in enumerate(wanted)}
            x_arr, obs_arr, calc_arr = loaded[pi], loaded[oi], loaded[ci]
            bkg_arr = loaded[bi] if bi is not None else np.zeros_like(x_arr)
            sigma_arr = loaded[ei] if ei is not None else None
        except (ValueError, TypeError, IndexError) as exc:
            logger.debug("Vectorized load failed, fallback to line-by-line: %s", exc)
            positions, observed, calculated, background, esd = [], [], [], [], []
            for line in data_rows:
                parts = line.split("\t")
                if len(parts) > max(pi, oi, ci):
                    # Разбор атомарный: сначала все четыре величины, потом все
                    # четыре добавления. Иначе битое число оставляет позицию в
                    # списке без интенсивности, и массивы расходятся по длине —
                    # рисунок падает на scatter.
                    try:
                        pos = _to_float(parts[pi])
                        obs_val = _to_float(parts[oi])
                        calc_val = _to_float(parts[ci])
                        bkg_val = _to_float(parts[bi]) if bi is not None else 0.0
                    except (ValueError, IndexError) as err:
                        logger.debug("Bad data line: %s — %s", line.strip(), err)
                        continue
                    positions.append(pos)
                    observed.append(obs_val)
                    calculated.append(calc_val)
                    background.append(bkg_val)
                    if ei is not None:
                        # σ разбирается мягко: битое значение не должно уничтожать
                        # саму точку профиля. Неполнота колонки ловится ниже.
                        try:
                            esd.append(_to_float(parts[ei]))
                        except (ValueError, IndexError):
                            esd.append(float("nan"))
            x_arr = np.array(positions)
            obs_arr = np.array(observed)
            calc_arr = np.array(calculated)
            bkg_arr = np.array(background)
            sigma_arr = np.array(esd) if ei is not None else None
    else:
        x_arr, obs_arr, calc_arr, bkg_arr = np.array([]), np.array([]), np.array([]), np.array([])
        sigma_arr = None

    # Полнота σ: колонка с дырами или нечисловым значением игнорируется целиком,
    # а не подменяется частичной полосой. Точки профиля при этом сохраняются.
    if sigma_arr is not None and (
        sigma_arr.size != x_arr.size or not bool(np.all(np.isfinite(sigma_arr))) or not bool(np.all(sigma_arr >= 0))
    ):
        logger.warning(
            "ObservedESD column in %s is incomplete or holds a non-numeric value; "
            "sigma is dropped and the reader falls back to sqrt(Y_obs)",
            filepath,
        )
        sigma_arr = None

    # ── пики ──────────────────────────────────────────────────────────────
    peaks_by_phase: dict[str, list[float]] = {}
    peaks_lines = _parse_section(lines, "PEAKS")
    if peaks_lines:
        header_line, *peak_rows = peaks_lines
        h = header_line.split("\t")
        pp = h.index("Position")
        pa = h.index("Assignment")
        for line in peak_rows:
            parts = line.split("\t")
            if len(parts) > max(pp, pa):
                try:
                    pos = _to_float(parts[pp])
                    assign = parts[pa].strip()
                    peaks_by_phase.setdefault(assign, []).append(pos)
                except ValueError as exc:
                    logger.debug("Bad peak line: %s — %s", line.strip(), exc)

    # ── Сортировка по умолчанию (в порядке появления в файле) ────────────
    sorted_phases = list(peaks_by_phase.keys())

    # ── Phases ────────────────────────────────────────────────────────────
    phases: list[Phase] = []
    for phase_id in sorted_phases:
        angles = peaks_by_phase[phase_id]
        pretty_override = (pretty_names or {}).get(phase_id)
        pretty_name = pretty_override if pretty_override is not None else phase_id
        label_source = LabelSource.CUSTOM if pretty_override is not None else LabelSource.FORMULA
        p_params = phase_params.get(phase_id)

        phases.append(
            Phase(
                phase_id=phase_id,
                angles=np.array(angles),
                pretty_name=pretty_name,
                color=None,
                params=p_params,
                label_source=label_source,
            )
        )

    if len(x_arr) == 0:
        logger.warning("No data points in %s", filepath)

    return Diffractogram(
        x=x_arr,
        i_obs=obs_arr,
        i_calc=calc_arr,
        i_bkg=bkg_arr,
        phases=phases,
        stats=stats,
        title=title,
        sigma=sigma_arr,
    )
