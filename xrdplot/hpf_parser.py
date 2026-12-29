"""Парсер бинарных файлов проектов HighScore Plus (``.hpf`` / ``.bak``).

Файл ``.hpf`` со смещения 0 представляет собой стандартный ``zlib``-поток,
содержащий сериализованный документ HighScore Plus (версия формата 6).
Атомные массы элементов и символы 230 пространственных групп разрешаются
динамически через ``pymatgen`` без вшитых таблиц экземпляров.
"""

from __future__ import annotations

import functools
import logging
import math
import struct
import zlib
from dataclasses import dataclass, replace
from pathlib import Path
from typing import NamedTuple

import numpy as np
from pymatgen.core.periodic_table import Element
from pymatgen.symmetry.groups import SpaceGroup

from xrdplot.formula import empirical_formula
from xrdplot.models import (
    Diffractogram,
    LabelSource,
    Phase,
    PhaseParams,
    RefinementStats,
    ValueWithError,
)

logger = logging.getLogger(__name__)

PEAK_STRIDE = 192
SCAN_HEADER_SIZE = 201
SCAN_POINT_SIZE = 66
TREF_SIZE = 68
# Счётчик точек скана продублирован в четырёх полях заголовка TScanPoint.
SCAN_POINT_COUNT_OFFSETS = (149, 153, 189, 197)
# Смещения полей внутри 66-байтовой записи точки скана.
SCAN_BKG_OFFSET = 4
SCAN_CALC_OFFSET = 12
SCAN_POINT_FLAG_OFFSET = 36
SCAN_ESD_FLAG_OFFSET = 39
SCAN_OBS_OFFSET = 42
SCAN_X_OFFSET = 50
SCAN_ESD_OFFSET = 58


class HpfFormatError(ValueError):
    """Исключение при нарушении бинарной структуры потока ``.hpf``."""


@dataclass(frozen=True)
class _PeakRecord:
    position: float
    phase_id: int


class _LStr(NamedTuple):
    text: str
    end: int


class _TRef(NamedTuple):
    label: str
    value: ValueWithError
    end: int


class _LabelSpot(NamedTuple):
    start: int
    end: int


class _AtomTable(NamedTuple):
    counts: dict[str, float]
    end: int


class _PhaseBlock(NamedTuple):
    params: PhaseParams
    scale: ValueWithError
    zmv: float
    uid: int
    end: int


@functools.lru_cache(maxsize=128)
def _atomic_weight_f32(symbol: str) -> float:
    """Возвращает стандартную атомную массу элемента, округлённую к IEEE 754 float32."""
    try:
        mass = float(Element(symbol).atomic_mass)
    except Exception as exc:
        raise HpfFormatError(f"Unknown chemical element symbol: {symbol!r}") from exc
    (round_weight,) = struct.unpack("<f", struct.pack("<f", mass))
    return float(round_weight)


@functools.lru_cache(maxsize=256)
def _space_group_symbol(sg_code: int) -> str:
    """Преобразует целочисленный код пространственной группы HighScore Plus в символ Г–М."""
    sg_number = sg_code // 100
    if not (1 <= sg_number <= 230):
        return "N/A"
    try:
        return str(SpaceGroup.from_int_number(sg_number).symbol)
    except (ValueError, KeyError, IndexError, RuntimeError):
        return "N/A"


def _lstr(raw: bytes, off: int) -> _LStr:
    """Читает строку с 4-байтовым префиксом длины (uint32 LE) в кодировке Windows-1251."""
    if off < 0 or off + 4 > len(raw):
        raise HpfFormatError(f"String header out of range at offset {off}")
    (length,) = struct.unpack_from("<I", raw, off)
    if length > 100_000 or off + 4 + length > len(raw):
        raise HpfFormatError(f"Invalid string length {length} at offset {off}")
    text = raw[off + 4 : off + 4 + length].decode("cp1251", errors="replace")
    return _LStr(text=text, end=off + 4 + length)


def _tref(raw: bytes, off: int) -> _TRef:
    """Читает запись TRefinable (68 байт: value@+5, deviation@+13) и её строковую метку."""
    if off < 0 or off + TREF_SIZE > len(raw):
        raise HpfFormatError(f"TRefinable out of range at offset {off}")
    numbers = struct.unpack_from("<dd", raw, off + 5)
    value, deviation = numbers
    label = _lstr(raw, off + TREF_SIZE)
    err = deviation if (math.isfinite(deviation) and deviation > 0.0) else None
    return _TRef(label=label.text, value=ValueWithError(value, err), end=label.end)


def _find_label(raw: bytes, start: int, suffix: str) -> _LabelSpot:
    """Ищет строку с префиксом длины, оканчивающуюся на ``suffix``."""
    needle = suffix.encode("cp1251")
    idx = raw.find(needle, start)
    while idx != -1:
        end = idx + len(needle)
        for lpos in range(idx - 4, max(idx - 128, start - 1), -1):
            if lpos >= 0:
                (declared_len,) = struct.unpack_from("<I", raw, lpos)
                if declared_len == end - (lpos + 4):
                    return _LabelSpot(start=lpos, end=end)
        idx = raw.find(needle, idx + 1)
    raise HpfFormatError(f"Label ending with {suffix!r} not found after offset {start}")


def _find_refinement_start(raw: bytes, scan_end: int) -> int:
    """Ищет начало блока глобальных параметров (пару ``Zero Shift`` + ``Specimen Displacement``)."""
    needle = b"Zero Shift"
    search_from = scan_end + TREF_SIZE + 4
    idx = raw.find(needle, search_from)
    while idx != -1:
        lpos = idx - 4
        tref_start = lpos - TREF_SIZE
        if tref_start >= scan_end:
            (str_len,) = struct.unpack_from("<I", raw, lpos)
            if len(needle) <= str_len <= 64 and lpos + 4 + str_len + TREF_SIZE + 4 <= len(raw):
                zero_shift = _tref(raw, tref_start)
                if zero_shift.label.startswith("Zero Shift"):
                    (len2,) = struct.unpack_from("<I", raw, zero_shift.end + TREF_SIZE)
                    if len2 <= 100_000 and zero_shift.end + TREF_SIZE + 4 + len2 <= len(raw):
                        specimen = _tref(raw, zero_shift.end)
                        if specimen.label.startswith("Specimen Displacement"):
                            return tref_start
        idx = raw.find(needle, idx + 1)
    raise HpfFormatError(f"Refinement global parameters not found after offset {scan_end}")


def _scan_point_count(raw: bytes, scan_start: int) -> int:
    """Возвращает число точек скана из заголовка ``TScanPoint``.

    В обычном файле HighScore Plus все четыре поля ``SCAN_POINT_COUNT_OFFSETS``
    равны числу точек, но в файле с незаполненной парой массивов скана (HPF,
    сохранённый HighScore Plus 3.0.5 после правки скана) поля 149 и 189 обнулены
    при ``153 = 197 = N``. Берётся наибольший счётчик; значение вне границ потока
    означает повреждённый заголовок.
    """
    body_start = scan_start + SCAN_HEADER_SIZE
    capacity = max(0, (len(raw) - body_start) // SCAN_POINT_SIZE)
    counts: list[int] = []
    for off in SCAN_POINT_COUNT_OFFSETS:
        (value,) = struct.unpack_from("<i", raw, scan_start + off)
        if value < 0 or value > capacity:
            raise HpfFormatError(f"Invalid scan point count {value} at offset {scan_start + off}")
        counts.append(value)
    return max(counts)


def _cell_volume(
    a: float,
    b: float,
    c: float,
    alpha: float,
    beta: float,
    gamma: float,
) -> float:
    """Вычисляет объём элементарной ячейки по общей триклинной формуле."""
    ca = math.cos(math.radians(alpha))
    cb = math.cos(math.radians(beta))
    cg = math.cos(math.radians(gamma))
    term = max(0.0, 1.0 - ca * ca - cb * cb - cg * cg + 2.0 * ca * cb * cg)
    return a * b * c * math.sqrt(term)


def infer_formula_units_z(counts: dict[str, float]) -> int:
    """Определяет число формульных единиц Z в элементарной ячейке как НОД целых заселённостей."""
    if not counts:
        return 1
    int_counts: list[int] = []
    for val in counts.values():
        rounded = round(val)
        if rounded <= 0 or not math.isclose(val, rounded, abs_tol=1e-2):
            return 1
        int_counts.append(int(rounded))
    return functools.reduce(math.gcd, int_counts)


def _parse_atoms(raw: bytes, off: int) -> _AtomTable:
    """Разбирает список атомов фазы и возвращает словарь {элемент: число_атомов_в_ячейке}."""
    (n_atoms,) = struct.unpack_from("<i", raw, off + 34)
    if n_atoms < 0 or n_atoms > 10_000:
        raise HpfFormatError(f"Invalid atom count {n_atoms} at offset {off + 34}")
    p = off + 42
    counts: dict[str, float] = {}
    for index in range(n_atoms):
        for _ in range(3):  # X, Y, Z
            p = _tref(raw, p).end
        p += 4
        p = _tref(raw, p).end  # Biso
        occupancy = _tref(raw, p)  # Site occupancy factor
        p = occupancy.end
        p = _lstr(raw, p).end  # Site label
        element = _lstr(raw, p)
        p = element.end
        p += 8
        wyckoff = _lstr(raw, p)
        p = wyckoff.end
        digits = "".join(ch for ch in wyckoff.text if ch.isdigit())
        multiplicity = int(digits) if digits else 1
        elem_clean = element.text.strip()
        if elem_clean:
            counts[elem_clean] = counts.get(elem_clean, 0.0) + multiplicity * occupancy.value.value
        for _ in range(6):  # B11..B23
            p = _tref(raw, p).end
        if index < n_atoms - 1:
            p += 30
    return _AtomTable(counts=counts, end=p)


def _parse_phase(
    raw: bytes,
    start: int,
) -> _PhaseBlock:
    """Разбирает одну фазу TPhase из бинарного потока."""
    factor_spot = _find_label(raw, start, " Scale Factor")
    scale_tref = _tref(raw, factor_spot.start - TREF_SIZE)
    p = scale_tref.end + 4
    cell: list[ValueWithError] = []
    for _ in range(6):
        cell_tref = _tref(raw, p)
        cell.append(cell_tref.value)
        p = cell_tref.end
    atoms = _parse_atoms(raw, p)
    counts = atoms.counts
    roughness = _find_label(raw, atoms.end, " Roughness")
    (rbragg_val,) = struct.unpack_from("<d", raw, roughness.end + 41)
    pt = _lstr(raw, roughness.end + 49).end
    pt = _lstr(raw, pt + 28).end
    formula_lstr = _lstr(raw, pt + 8)
    pt = formula_lstr.end
    pt = _lstr(raw, pt).end
    for _ in range(5):
        pt = _lstr(raw, pt).end
    tail = struct.unpack_from("<iii", raw, pt + 77)
    uid, _flag, sg_code = tail

    a, b, c, alpha, beta, gamma = cell
    vol_val = _cell_volume(a.value, b.value, c.value, alpha.value, beta.value, gamma.value)
    cell_mass = sum(count * _atomic_weight_f32(el) for el, count in counts.items())
    z_units = infer_formula_units_z(counts)
    formula_unit_mass = cell_mass / z_units if z_units > 0 else cell_mass

    params = PhaseParams(
        RBragg=ValueWithError(rbragg_val) if rbragg_val > 0.0 else None,
        a=a,
        b=b,
        c=c,
        alpha=alpha,
        beta=beta,
        gamma=gamma,
        Volume=ValueWithError(vol_val),
        Weight_Percentage=ValueWithError(100.0),
        FormulaMass=ValueWithError(formula_unit_mass) if formula_unit_mass > 0.0 else None,
        SpaceGroup=_space_group_symbol(sg_code),
        chemical_formula=empirical_formula(formula_lstr.text),
    )
    refined_vol = params.get_volume_with_error()
    if refined_vol is not None:
        params = replace(params, Volume=refined_vol)

    return _PhaseBlock(
        params=params,
        scale=scale_tref.value,
        zmv=cell_mass * vol_val,
        uid=uid,
        end=pt + 89,
    )


def _compute_hill_howard_weights(
    scales: list[ValueWithError],
    zmv_products: list[float],
) -> list[ValueWithError]:
    """Вычисляет массовые доли фаз по методу Хилла–Ховарда: W_i = 100 * S_i*(Z_i*M_i)*V_i / sum."""
    terms = [s.value * zmv for s, zmv in zip(scales, zmv_products, strict=True)]
    total = sum(terms)
    if total <= 0.0:
        return [ValueWithError(0.0) for _ in scales]
    multi = len(scales) > 1
    result: list[ValueWithError] = []
    for s, term in zip(scales, terms, strict=True):
        w = 100.0 * term / total
        err = w * (s.error / s.value) if (multi and s.error is not None and s.value > 0.0) else None
        result.append(ValueWithError(w, err))
    return result


def parse_hpf(
    filepath: Path | str,
    pretty_names: dict[str, str] | None = None,
    title: str | None = None,
) -> Diffractogram:
    """Читает бинарный файл HighScore Plus (``.hpf`` / ``.bak``) и возвращает :class:`Diffractogram`."""
    path = Path(filepath)
    compressed = path.read_bytes()
    try:
        raw = zlib.decompress(compressed)
    except zlib.error as exc:
        raise HpfFormatError(f"File {path} is not a valid zlib-compressed HPF stream") from exc

    (version,) = struct.unpack_from("<I", raw, 0)
    if version != 6:
        raise HpfFormatError(f"Unsupported HPF document version: {version}")

    off = 4
    doc_strings: list[str] = []
    for _ in range(4):
        doc = _lstr(raw, off)
        doc_strings.append(doc.text)
        off = doc.end

    if raw[off]:
        (bmp_size,) = struct.unpack_from("<I", raw, off + 1)
        off += 5 + bmp_size
    else:
        off += 1

    (hist_count,) = struct.unpack_from("<I", raw, off + 187)
    pos = off + 191
    for _ in range(hist_count):
        pos = _lstr(raw, pos).end
    dataset = _lstr(raw, pos + 2)
    dataset_name = dataset.text
    pos = dataset.end

    # Пики TPeak (192 байта на запись)
    (peak_count,) = struct.unpack_from("<I", raw, pos + 10)
    peaks_start = pos + 14
    peaks: list[_PeakRecord] = []
    for i in range(peak_count):
        base = peaks_start + i * PEAK_STRIDE
        (pk_pos,) = struct.unpack_from("<d", raw, base + 14)
        (pk_phase_id,) = struct.unpack_from("<i", raw, base + 164)
        peaks.append(_PeakRecord(position=pk_pos, phase_id=pk_phase_id))

    # Точки скана TScanPoint (заголовок 201 байт + точки по 66 байт)
    scan_start = peaks_start + peak_count * PEAK_STRIDE
    n_points = _scan_point_count(raw, scan_start)
    pts_offset = scan_start + SCAN_HEADER_SIZE

    x_list: list[float] = []
    obs_list: list[float] = []
    calc_list: list[float] = []
    bkg_list: list[float] = []
    esd_list: list[float] = []
    all_esd = True
    has_positive_esd = False

    for k in range(n_points):
        base = pts_offset + k * SCAN_POINT_SIZE
        if not raw[base + SCAN_POINT_FLAG_OFFSET]:
            continue
        f3 = raw[base + SCAN_ESD_FLAG_OFFSET]
        (b_i,) = struct.unpack_from("<d", raw, base + SCAN_BKG_OFFSET)
        (c_i,) = struct.unpack_from("<d", raw, base + SCAN_CALC_OFFSET)
        (o_i,) = struct.unpack_from("<d", raw, base + SCAN_OBS_OFFSET)
        (x_i,) = struct.unpack_from("<d", raw, base + SCAN_X_OFFSET)
        (e_i,) = struct.unpack_from("<d", raw, base + SCAN_ESD_OFFSET)
        x_list.append(x_i)
        obs_list.append(o_i)
        calc_list.append(c_i)
        bkg_list.append(b_i)
        esd_list.append(e_i)
        all_esd = all_esd and bool(f3) and math.isfinite(e_i) and e_i >= 0.0
        if e_i > 0.0:
            has_positive_esd = True

    scan_end = pts_offset + n_points * SCAN_POINT_SIZE
    x_arr = np.array(x_list, dtype=float)
    obs_arr = np.array(obs_list, dtype=float)
    calc_arr = np.array(calc_list, dtype=float)
    bkg_arr = np.array(bkg_list, dtype=float)
    sigma_arr = np.array(esd_list, dtype=float) if (all_esd and has_positive_esd and esd_list) else None

    # Защищённый разбор глобальных параметров и фаз (могут отсутствовать в сыром скане)
    stats: RefinementStats | None = None
    phases: list[Phase] = []

    try:
        p = _find_refinement_start(raw, scan_end)
        p = _tref(raw, p).end  # Zero Shift
        p = _tref(raw, p).end  # Specimen Displacement
        ratio_values = struct.unpack_from("<dddd", raw, p + 12)
        rp_val, rwp_val, rexp_val, gof_val = ratio_values
        if rwp_val > 0.0 or rp_val > 0.0:
            stats = RefinementStats(
                Rwp=ValueWithError(rwp_val),
                Rp=ValueWithError(rp_val),
                Rexp=ValueWithError(rexp_val),
                GOF=ValueWithError(gof_val),
            )

        sr_end = _find_label(raw, p, "Profile Fit Shape 3 Right").end
        (n_phases,) = struct.unpack_from("<i", raw, sr_end + 32)
        if 0 < n_phases <= 100:
            parsed_params: list[PhaseParams] = []
            scales: list[ValueWithError] = []
            zmv_list: list[float] = []
            uids: list[int] = []
            titles: list[str] = []
            p_cursor = sr_end
            for _ in range(n_phases):
                factor_spot = _find_label(raw, p_cursor, " Scale Factor")
                label_sf = _tref(raw, factor_spot.start - TREF_SIZE)
                phase_title_from_sf = label_sf.label[: -len(" Scale Factor")].strip()
                block = _parse_phase(raw, p_cursor)
                parsed_params.append(block.params)
                scales.append(block.scale)
                zmv_list.append(block.zmv)
                uids.append(block.uid)
                titles.append(phase_title_from_sf)
                p_cursor = block.end

            weights = _compute_hill_howard_weights(scales, zmv_list)
            for idx_p, (p_params, weight, uid, p_title) in enumerate(
                zip(parsed_params, weights, uids, titles, strict=True)
            ):
                phase_id = p_title or f"Phase_{idx_p}"
                pretty_override = (pretty_names or {}).get(phase_id)
                pretty = pretty_override if pretty_override is not None else phase_id
                label_source = LabelSource.CUSTOM if pretty_override is not None else LabelSource.FORMULA
                if p_params.chemical_formula is None:
                    logger.warning("Phase %s: chemical formula unavailable; using fallback label", phase_id)
                angles = np.array(
                    [pk.position for pk in peaks if pk.phase_id == uid],
                    dtype=float,
                )
                phases.append(
                    Phase(
                        phase_id=phase_id,
                        angles=angles,
                        pretty_name=pretty,
                        color=None,
                        params=replace(p_params, Weight_Percentage=weight),
                        label_source=label_source,
                    )
                )
    except (HpfFormatError, struct.error) as exc:
        logger.debug("Raw scan or incomplete refinement block in %s: %s", path, exc)

    return Diffractogram(
        x=x_arr,
        i_obs=obs_arr,
        i_calc=calc_arr,
        i_bkg=bkg_arr,
        phases=phases,
        stats=stats,
        title=title or dataset_name or next(iter(doc_strings), ""),
        sigma=sigma_arr,
    )
