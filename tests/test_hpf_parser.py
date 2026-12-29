"""Тесты бинарного парсера ``.hpf`` на синтетическом потоке HighScore Plus (версия 6).

Фикстура собирает валидный сжатый ``zlib``-поток без привязки к внешним файлам.
"""

from __future__ import annotations

import struct
import zlib
from enum import StrEnum
from pathlib import Path

import pytest

from xrdplot.hpf_parser import HpfFormatError, infer_formula_units_z, parse_hpf
from xrdplot.models import LabelSource


def _pack_lstr(text: str) -> bytes:
    raw = text.encode("cp1251")
    return struct.pack("<I", len(raw)) + raw


def _pack_tref(label: str, value: float, deviation: float = 0.0) -> bytes:
    header = bytearray(68)
    struct.pack_into("<dd", header, 5, value, deviation)
    return bytes(header) + _pack_lstr(label)


def _pack_atom(element: str, wyckoff: str, sof: float = 1.0) -> bytes:
    buf = bytearray()
    for coord in ("X", "Y", "Z"):
        buf.extend(_pack_tref(coord, 0.0))
    buf.extend(b"\x00" * 4)
    buf.extend(_pack_tref("Biso", 0.5))
    buf.extend(_pack_tref("Sof", sof))
    buf.extend(_pack_lstr(f"{element}1"))
    buf.extend(_pack_lstr(element))
    buf.extend(b"\x00" * 8)
    buf.extend(_pack_lstr(wyckoff))
    for i in range(6):
        buf.extend(_pack_tref(f"B{i}", 0.0))
    return bytes(buf)


class _ScanCountMode(StrEnum):
    """Вариант раскладки счётчика точек в заголовке TScanPoint."""

    PRIMARY = "primary"
    SECONDARY = "secondary"
    ALL = "all"


_SCAN_COUNT_OFFSETS: dict[_ScanCountMode, tuple[int, ...]] = {
    _ScanCountMode.PRIMARY: (189,),
    _ScanCountMode.SECONDARY: (153, 197),
    _ScanCountMode.ALL: (149, 153, 189, 197),
}


def _build_synthetic_hpf(
    with_refinement: bool = True,
    *,
    powdll_prolog: bool = False,
    with_bibliography: bool = False,
    esd_mode: str = "absent",
    scan_count_mode: _ScanCountMode = _ScanCountMode.PRIMARY,
) -> bytes:
    buf = bytearray()
    buf.extend(struct.pack("<I", 6))  # version 6
    for s in ("SampleDoc", "sample.hpf", "HighScore Plus", "3.0.5"):
        buf.extend(_pack_lstr(s))
    buf.append(0)  # no BMP preview
    buf.extend(b"\x00" * 187)
    buf.extend(struct.pack("<I", 1))  # 1 history entry
    buf.extend(_pack_lstr("Init"))
    buf.extend(b"\x00" * 2)
    buf.extend(_pack_lstr("Dataset_A"))

    # Peaks: 2 peaks for phase UniqueID=1
    buf.extend(b"\x00" * 10)
    buf.extend(struct.pack("<I", 2))
    for pos in (26.64, 50.14):
        pk = bytearray(192)
        struct.pack_into("<d", pk, 14, pos)
        struct.pack_into("<i", pk, 164, 1)
        buf.extend(pk)

    # Scan header (201B) + 3 points (66B each)
    scan_hdr = bytearray(201)
    struct.pack_into("<d", scan_hdr, 4, 1.5406)
    for off in _SCAN_COUNT_OFFSETS[scan_count_mode]:
        struct.pack_into("<i", scan_hdr, off, 3)
    buf.extend(scan_hdr)

    f3_flag = 0 if esd_mode == "absent" else 1
    for x_i, o_i, c_i, b_i in (
        (20.0, 100.0, 98.0, 10.0),
        (20.02, 250.0, 245.0, 10.0),
        (20.04, 120.0, 118.0, 10.0),
    ):
        e_i = (o_i**0.5) if esd_mode == "positive" else 0.0
        pt = struct.pack(
            "<idddd4BHddd",
            1,
            b_i,
            c_i,
            1.0,
            0.0,
            1,
            1,
            1,
            f3_flag,
            1,
            o_i,
            x_i,
            e_i,
        )
        buf.extend(pt)

    if not with_refinement:
        return zlib.compress(bytes(buf))

    # Global parameters
    if powdll_prolog:
        buf.extend(b"\x00" * 60)
        buf.extend(_pack_lstr("Administrator"))
        buf.extend(struct.pack("<I", 2))
        buf.extend(_pack_lstr("File created with PowDLL. Nikos Kourkoumelis (nkourkou@cc.uoi.gr)"))
        buf.extend(_pack_lstr("Bruker AXS Config Program"))
        buf.extend(b"\x00" * 16)
        buf.extend(_pack_lstr("Theta/Theta D5000"))
        buf.extend(b"\x00" * 24)
        buf.extend(_pack_lstr("Author"))
        buf.extend(_pack_lstr(r"E:\data\sample.raw"))
        buf.extend(b"\x00" * 200)
        buf.extend(_pack_tref("Zero Shift [°2Theta]", -0.12, 0.001))
        buf.extend(_pack_tref("Specimen Displacement [mm]", 0.0))
    else:
        buf.extend(b"\x00" * 112)
        buf.extend(_pack_lstr("Author"))
        buf.extend(_pack_lstr("source.asc"))
        buf.extend(b"\x00" * 182)
        buf.extend(_pack_tref("Zero Shift", 0.01, 0.001))
        buf.extend(_pack_tref("Specimen Displacement", 0.0))

    post_sd = bytearray(170)
    struct.pack_into("<dddd", post_sd, 12, 4.2, 5.8, 3.1, 3.5)  # Rp, Rwp, Rexp, GOF
    buf.extend(post_sd)
    buf.extend(_pack_tref("Profile Fit Shape 3 Right", 0.0))

    # Phases block (1 phase: SiO2, Z=3 in trigonal cell P3_221, sg=15400)
    hdr_phases = bytearray(36)
    struct.pack_into("<i", hdr_phases, 32, 1)
    buf.extend(hdr_phases)

    buf.extend(_pack_tref("SiO2 Scale Factor", 0.002, 0.0001))
    buf.extend(b"\x00" * 4)
    for name, val, err in (
        ("a", 4.913, 0.001),
        ("b", 4.913, 0.001),
        ("c", 5.405, 0.002),
        ("alpha", 90.0, 0.0),
        ("beta", 90.0, 0.0),
        ("gamma", 120.0, 0.0),
    ):
        buf.extend(_pack_tref(name, val, err))

    atoms_hdr = bytearray(42)
    struct.pack_into("<i", atoms_hdr, 34, 2)
    buf.extend(atoms_hdr)
    buf.extend(_pack_atom("Si", "3a", 1.0))
    buf.extend(b"\x00" * 30)
    buf.extend(_pack_atom("O", "6c", 1.0))

    buf.extend(_pack_tref("SiO2 Roughness", 0.0))
    r_tail = bytearray(49)
    struct.pack_into("<d", r_tail, 41, 2.45)  # RBragg
    buf.extend(r_tail)
    buf.extend(_pack_lstr("SiO2"))
    buf.extend(b"\x00" * 28)
    buf.extend(_pack_lstr("Silicon oxide"))
    buf.extend(b"\x00" * 8)
    buf.extend(_pack_lstr("Si3 O6"))
    buf.extend(_pack_lstr("SiO2"))
    if with_bibliography:
        buf.extend(_pack_lstr("Phase diagram of the La-Se system"))
        buf.extend(_pack_lstr("Author A., Author B."))
        buf.extend(_pack_lstr(""))
        buf.extend(_pack_lstr("Inorganic Materials"))
        buf.extend(_pack_lstr("INOMAF"))
        uid_block = bytearray(89)
        struct.pack_into("<iii", uid_block, 77, 1, 0, 22000)
        buf.extend(uid_block)
    else:
        uid_block = bytearray(109)
        struct.pack_into("<iii", uid_block, 97, 1, 0, 15400)
        buf.extend(uid_block)

    return zlib.compress(bytes(buf))


def test_infer_formula_units_z() -> None:
    assert infer_formula_units_z({"Si": 3.0, "O": 6.0}) == 3
    assert infer_formula_units_z({"Al": 12.0, "O": 18.0}) == 6
    assert infer_formula_units_z({"Na": 0.5, "K": 0.5, "Cl": 1.0}) == 1


def test_parse_hpf_full_refinement(tmp_path: Path) -> None:
    hpf_file = tmp_path / "sample.hpf"
    hpf_file.write_bytes(_build_synthetic_hpf(with_refinement=True))

    diff = parse_hpf(hpf_file, title="Quartz")
    assert diff.title == "Quartz"
    assert diff.x.tolist() == pytest.approx([20.0, 20.02, 20.04])
    assert diff.i_obs.tolist() == pytest.approx([100.0, 250.0, 120.0])
    assert diff.stats is not None
    assert diff.stats.Rwp is not None
    assert diff.stats.Rwp.value == pytest.approx(5.8)
    assert len(diff.phases) == 1

    (phase,) = diff.phases
    assert phase.phase_id == "SiO2"
    assert phase.display_label() == "SiO$_2$"
    assert phase.label_source is LabelSource.FORMULA
    assert phase.angles.tolist() == pytest.approx([26.64, 50.14])
    assert phase.params is not None
    assert phase.params.chemical_formula == "SiO2"
    assert phase.params.SpaceGroup == "P3_221"
    # Молярная масса приведена к 1 формульной единице SiO2 (~60.08 г/моль), а не Si3O6 (~180.25)
    assert phase.params.FormulaMass is not None
    assert phase.params.FormulaMass.value == pytest.approx(60.084, rel=1e-2)


def test_parse_hpf_explicit_pretty_names_switch_to_custom_label(tmp_path: Path) -> None:
    hpf_file = tmp_path / "sample.hpf"
    hpf_file.write_bytes(_build_synthetic_hpf(with_refinement=True))

    diff = parse_hpf(hpf_file, pretty_names={"SiO2": "Quartz"})
    (phase,) = diff.phases

    assert phase.label_source is LabelSource.CUSTOM
    assert phase.display_label() == "Quartz"
    assert phase.params is not None
    assert phase.params.chemical_formula == "SiO2"


def test_parse_hpf_raw_scan_without_refinement(tmp_path: Path) -> None:
    hpf_file = tmp_path / "raw_scan.hpf"
    hpf_file.write_bytes(_build_synthetic_hpf(with_refinement=False))

    diff = parse_hpf(hpf_file)
    assert diff.title == "Dataset_A"
    assert diff.x.size == 3
    assert diff.phases == []
    assert diff.stats is None


def test_parse_hpf_scan_count_from_secondary_fields(tmp_path: Path) -> None:
    """В HPF с обнулёнными полями 149/189 счётчик точек читается из полей 153/197."""
    hpf_file = tmp_path / "secondary_counts.hpf"
    hpf_file.write_bytes(_build_synthetic_hpf(with_refinement=False, scan_count_mode=_ScanCountMode.SECONDARY))

    diff = parse_hpf(hpf_file)
    assert diff.x.tolist() == pytest.approx([20.0, 20.02, 20.04])
    assert diff.i_obs.tolist() == pytest.approx([100.0, 250.0, 120.0])


def test_parse_hpf_invalid_stream_raises(tmp_path: Path) -> None:
    bad_file = tmp_path / "broken.hpf"
    bad_file.write_bytes(b"not a zlib stream")
    with pytest.raises(HpfFormatError):
        parse_hpf(bad_file)


def test_parse_hpf_powdll_prolog_bibliography_and_zero_esd(tmp_path: Path) -> None:
    hpf_file = tmp_path / "powdll.hpf"
    hpf_file.write_bytes(
        _build_synthetic_hpf(
            with_refinement=True,
            powdll_prolog=True,
            with_bibliography=True,
            esd_mode="zero",
        )
    )
    diff = parse_hpf(hpf_file)
    assert diff.stats is not None
    assert diff.stats.Rwp is not None
    assert diff.stats.Rwp.value == pytest.approx(5.8)
    assert len(diff.phases) == 1
    (phase,) = diff.phases
    assert phase.angles.tolist() == pytest.approx([26.64, 50.14])
    assert phase.params is not None
    assert phase.params.SpaceGroup == "I-43d"
    assert diff.sigma is None


def test_parse_hpf_preserves_positive_esd(tmp_path: Path) -> None:
    hpf_file = tmp_path / "with_esd.hpf"
    hpf_file.write_bytes(_build_synthetic_hpf(with_refinement=False, esd_mode="positive"))
    diff = parse_hpf(hpf_file)
    assert diff.sigma is not None
    assert diff.sigma.tolist() == pytest.approx([10.0, 250.0**0.5, 120.0**0.5])
