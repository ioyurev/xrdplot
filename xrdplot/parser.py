"""
Парсинг текстовых файлов экспорта XRD-данных.
"""
from __future__ import annotations

import io
import logging
from pathlib import Path

import numpy as np

from dataclasses import replace
from xrdplot.models import (
    Diffractogram,
    Phase,
    PhaseParams,
    RefinementStats,
    ValueWithError,
)

logger = logging.getLogger(__name__)


def _to_float(s: str) -> float:
    """Безопасно переводит строку в float, заменяя запятую на точку."""
    return float(s.replace(',', '.'))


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
            for key in ('RBragg', 'a', 'b', 'c', 'alpha', 'beta', 'gamma', 'Volume', 'Weight_Percentage', 'FormulaMass'):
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
                FormulaMass=kv.get('FormulaMass'),
                SpaceGroup=row.get('SpaceGroup', "").strip() or None,
            )
            
            # Пересчитываем объем по методике IUCr, если есть все параметры
            refined_vol = params.get_volume_with_error()
            if refined_vol:
                params = replace(params, Volume=refined_vol)
            
            phase_params[name] = params

    # ── перенормировка весовых долей к 100% ───────────────────────────────
    phase_params = _renormalize_weights(phase_params)

    # ── точки данных ──────────────────────────────────────────────────────
    data_lines = _parse_section(lines, 'DATA_POINTS')
    if data_lines:
        h = data_lines[0].split('\t')
        pi = h.index('Position')
        oi = h.index('Observed')
        ci = h.index('Calculated')
        bi = h.index('Background') if 'Background' in h else None
        cols = (pi, oi, ci) if bi is None else (pi, oi, ci, bi)

        try:
            raw_block = '\n'.join(data_lines[1:]).replace(',', '.')
            arr = np.loadtxt(io.StringIO(raw_block), delimiter='\t', usecols=cols, unpack=True)
            if arr.ndim == 1:
                arr = arr.reshape(-1, 1)
            if bi is None:
                x_arr, obs_arr, calc_arr = arr[0], arr[1], arr[2]
                bkg_arr = np.zeros_like(x_arr)
            else:
                x_arr, obs_arr, calc_arr, bkg_arr = arr[0], arr[1], arr[2], arr[3]
        except Exception as exc:
            logger.debug('Vectorized load failed, fallback to line-by-line: %s', exc)
            positions, observed, calculated, background = [], [], [], []
            for line in data_lines[1:]:
                parts = line.split('\t')
                if len(parts) > max(pi, oi, ci):
                    try:
                        positions.append(_to_float(parts[pi]))
                        observed.append(_to_float(parts[oi]))
                        calculated.append(_to_float(parts[ci]))
                        background.append(
                            _to_float(parts[bi]) if bi is not None else 0.0
                        )
                    except (ValueError, IndexError) as err:
                        logger.debug('Bad data line: %s — %s', line.strip(), err)
            x_arr = np.array(positions)
            obs_arr = np.array(observed)
            calc_arr = np.array(calculated)
            bkg_arr = np.array(background)
    else:
        x_arr, obs_arr, calc_arr, bkg_arr = np.array([]), np.array([]), np.array([]), np.array([])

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
                    pos = _to_float(parts[pp])
                    assign = parts[pa].strip()
                    peaks_by_phase.setdefault(assign, []).append(pos)
                except ValueError as exc:
                    logger.debug('Bad peak line: %s — %s', line.strip(), exc)

    # ── Сортировка по умолчанию (в порядке появления в файле) ────────────
    sorted_phases = list(peaks_by_phase.keys())

    # ── Phases ────────────────────────────────────────────────────────────
    phases: list[Phase] = []
    for phase_id in sorted_phases:
        angles = peaks_by_phase[phase_id]
        pretty_name = (pretty_names or {}).get(phase_id, phase_id)
        p_params = phase_params.get(phase_id)

        phases.append(Phase(
            phase_id=phase_id,
            angles=np.array(angles),
            pretty_name=pretty_name,
            color=None,
            params=p_params,
        ))

    if len(x_arr) == 0:
        logger.warning('No data points in %s', filepath)

    return Diffractogram(
        x=x_arr,
        i_obs=obs_arr,
        i_calc=calc_arr,
        i_bkg=bkg_arr,
        phases=phases,
        stats=stats,
        title=title,
    )
