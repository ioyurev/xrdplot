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
    weights = {
        pid: p.Weight_Percentage
        for pid, p in phase_params.items()
        if p.Weight_Percentage is not None
    }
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
            result[pid] = PhaseParams(
                RBragg=p.RBragg,
                a=p.a,
                b=p.b,
                c=p.c,
                alpha=p.alpha,
                beta=p.beta,
                gamma=p.gamma,
                Volume=p.Volume,
                Weight_Percentage=new_w,
                SpaceGroup=p.SpaceGroup,
            )
        else:
            result[pid] = p
    return result


def parse_xrd_file(
    filepath: Path | str,
    pretty_names: dict[str, str] | None = None,
    color_registry: dict[str, tuple | str] | None = None,
    show_weight: bool = True,
) -> XRDData:
    """Читает файл экспорта и возвращает :class:`~xrdplot.models.XRDData`.

    Args:
        filepath:      Путь к файлу (кодировка ANSI).
        pretty_names:  Словарь ``{phase_id: label}``.
        color_registry: Общий реестр цветов фаз.
        show_weight:   Показывать массовую долю в метке фазы.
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
            for key in ('RBragg', 'a', 'b', 'c', 'alpha', 'beta', 'gamma', 'Volume', 'Weight_Percentage'):
                p = _parse_value(row.get(key, "").strip())
                if p is not None:
                    kv[key] = p
            
            params = PhaseParams(
                RBragg=kv.get('RBragg'),
                a=kv.get('a'),
                b=kv.get('b'),
                c=kv.get('c'),
                alpha=kv.get('alpha'),
                beta=kv.get('beta'),
                gamma=kv.get('gamma'),
                Volume=kv.get('Volume'),
                Weight_Percentage=kv.get('Weight_Percentage'),
                SpaceGroup=row.get('SpaceGroup', "").strip() or None,
            )
            
            # Пересчитываем объем по методике IUCr, если есть все параметры
            refined_vol = params.get_volume_with_error()
            if refined_vol:
                params = PhaseParams(
                    RBragg=params.RBragg,
                    a=params.a,
                    b=params.b,
                    c=params.c,
                    alpha=params.alpha,
                    beta=params.beta,
                    gamma=params.gamma,
                    Volume=refined_vol,
                    Weight_Percentage=params.Weight_Percentage,
                    SpaceGroup=params.SpaceGroup,
                )
            
            phase_params[name] = params

    # ── перенормировка весовых долей к 100% ───────────────────────────────
    phase_params = _renormalize_weights(phase_params)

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

    # ── Сортировка по умолчанию (в порядке появления в файле) ────────────
    sorted_phases = list(peaks_by_phase.keys())

    # ── BraggAngles ───────────────────────────────────────────────────────
    if color_registry is None:
        reset_colors()

    bragg_series: list[BraggAngles] = []
    for phase_id in sorted_phases:
        angles = peaks_by_phase[phase_id]
        label = (pretty_names or {}).get(phase_id, phase_id)

        if show_weight:
            weight = (phase_params.get(phase_id) or PhaseParams()).Weight_Percentage
            if weight is not None:
                label = rf'{label} $-$ {weight.to_compact()}%'

        color = (
            color_for(phase_id, color_registry)
            if color_registry is not None
            else next_color()
        )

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
