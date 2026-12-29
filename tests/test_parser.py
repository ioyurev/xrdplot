"""Разбор текстового экспорта HighScore Plus на синтетическом файле.

Синтетика, а не эталонный дамп: файл экспорта несёт данные конкретной работы, а
проверяются здесь структура секций и поведение парсера. Кодировка — cp1252,
потому что парсер читает файл с ``encoding='ansi'``.
"""

import numpy as np
import pytest

from xrdplot.parser import parse_hsp_export

EXPORT = """[GLOBAL_PARAMETERS]
Rwp: 5.77 +- 0.10
Rp: 4.50 +- 0.08
Rexp: 7.21 +- 0.05
GOF: 0.64 +- 0.02

[PHASES]
Title\tRBragg\ta\tb\tc\talpha\tbeta\tgamma\tVolume\tWeight_Percentage\tFormulaMass\tSpaceGroup
SmS\t1.20 +- 0.10\t5.970 +- 0.001\t5.970 +- 0.001\t5.970 +- 0.001\t90\t90\t90\t212.0 +- 0.1\t100.0 +- 0.0\t184.0\tFm-3m

[DATA_POINTS]
Position\tObserved\tCalculated\tBackground
10.000\t50.0\t48.0\t10.0
10.020\t52.0\t50.0\t10.0
10.040\t40.0\t39.0\t10.0

[PEAKS]
Position\tAssignment
27.10\tSmS
31.40\tSmS
"""


def _write(tmp_path, text=EXPORT):
    path = tmp_path / "sample_XRD_Export.txt"
    path.write_text(text, encoding="cp1252")
    return path


def test_sections_are_parsed_into_the_model(tmp_path):
    diff = parse_hsp_export(_write(tmp_path), title="sample")

    assert diff.title == "sample"
    assert diff.stats.Rwp.value == pytest.approx(5.77)
    assert diff.stats.GOF.value == pytest.approx(0.64)
    assert [phase.phase_id for phase in diff.phases] == ["SmS"]
    (phase,) = diff.phases
    assert phase.angles.tolist() == pytest.approx([27.10, 31.40])
    assert phase.params.SpaceGroup == "Fm-3m"
    assert phase.params.Weight_Percentage.value == pytest.approx(100.0)
    assert diff.x.size == 3
    assert diff.i_obs.tolist() == pytest.approx([50.0, 52.0, 40.0])
    assert diff.i_bkg.tolist() == pytest.approx([10.0, 10.0, 10.0])


def test_old_export_without_esd_column_does_not_invent_sigma(tmp_path):
    """Старая схема без ObservedESD: σ не выдумывается, поле остаётся None."""
    assert parse_hsp_export(_write(tmp_path)).sigma is None


def test_missing_data_section_warns_instead_of_raising(tmp_path, caplog):
    diff = parse_hsp_export(_write(tmp_path, "[GLOBAL_PARAMETERS]\nRwp: 1.0 +- 0.0\n"))
    assert diff.x.size == 0
    assert any("No data points" in record.message for record in caplog.records)


def test_broken_number_drops_only_its_own_line(tmp_path):
    """Векторная загрузка падает на всей секции; построчная — сохраняет целые строки."""
    text = EXPORT.replace("10.020\t52.0\t50.0\t10.0", "10.020\tBROKEN\t50.0\t10.0")
    diff = parse_hsp_export(_write(tmp_path, text))

    assert diff.x.size == 2
    first_obs, second_obs = diff.i_obs
    assert np.isclose(first_obs, 50.0)
    assert np.isclose(second_obs, 40.0)


ESD_EXPORT = EXPORT.replace(
    "Position\tObserved\tCalculated\tBackground",
    "Position\tObserved\tCalculated\tBackground\tObservedESD",
).replace(
    "10.000\t50.0\t48.0\t10.0\n10.020\t52.0\t50.0\t10.0\n10.040\t40.0\t39.0\t10.0",
    "10.000\t50.0\t48.0\t10.0\t7.07\n10.020\t52.0\t50.0\t10.0\t7.21\n10.040\t40.0\t39.0\t10.0\t6.32",
)


def test_esd_column_is_read_into_sigma(tmp_path):
    """Схема 2.1: ObservedESD попадает в Diffractogram.sigma как есть."""
    diff = parse_hsp_export(_write(tmp_path, ESD_EXPORT))

    assert diff.sigma is not None
    assert diff.sigma.tolist() == pytest.approx([7.07, 7.21, 6.32])
    assert diff.i_obs.tolist() == pytest.approx([50.0, 52.0, 40.0])


def test_esd_without_background_keeps_columns_aligned(tmp_path):
    """Без колонки Background индексы колонок не должны сдвигаться."""
    text = (
        "[DATA_POINTS]\nPosition\tObserved\tCalculated\tObservedESD\n10.00\t50.0\t48.0\t7.07\n10.02\t52.0\t50.0\t7.21\n"
    )
    diff = parse_hsp_export(_write(tmp_path, text))

    assert diff.i_bkg.tolist() == [0.0, 0.0]
    assert diff.sigma.tolist() == pytest.approx([7.07, 7.21])


def test_incomplete_esd_column_is_dropped_as_a_whole(tmp_path, caplog):
    """Дыра в σ не должна убивать точки профиля и не должна давать полосу с провалами."""
    diff = parse_hsp_export(_write(tmp_path, ESD_EXPORT.replace("7.21", "N/A")))

    assert diff.x.size == 3
    assert diff.sigma is None
    assert any("ObservedESD" in record.message for record in caplog.records)


def test_formula_mass_is_normalized_by_formula_units_z(tmp_path):
    """FormulaMass элементарной ячейки делится на число формульных единиц Z из колонки Formula."""
    text = (
        EXPORT.replace(
            "Title\tRBragg\ta",
            "Title\tFormula\tRBragg\ta",
        )
        .replace(
            "SmS\t1.20 +- 0.10\t5.970",
            "SmS\tSm4.00 S4.00\t1.20 +- 0.10\t5.970",
        )
        .replace(
            "\t184.0\tFm-3m",
            "\t736.0\tFm-3m",
        )
    )
    diff = parse_hsp_export(_write(tmp_path, text))
    (phase,) = diff.phases
    assert phase.params is not None
    assert phase.params.chemical_formula == "SmS"
    assert phase.display_label() == "SmS"
    assert phase.params.FormulaMass is not None
    assert phase.params.FormulaMass.value == pytest.approx(184.0)


def test_explicit_pretty_names_switches_phase_to_custom_label(tmp_path):
    text = EXPORT.replace(
        "Title\tRBragg\ta",
        "Title\tFormula\tRBragg\ta",
    ).replace(
        "SmS\t1.20 +- 0.10\t5.970",
        "SmS\tSm4.00 S4.00\t1.20 +- 0.10\t5.970",
    )
    diff = parse_hsp_export(_write(tmp_path, text), pretty_names={"SmS": "Samarium sulfide"})
    (phase,) = diff.phases
    assert phase.display_label() == "Samarium sulfide"


def test_txt_formula_is_used_for_default_label(tmp_path):
    text = EXPORT.replace(
        "Title\tRBragg\ta",
        "Title\tChemical Formula\tRBragg\ta",
    ).replace(
        "SmS\t1.20 +- 0.10\t5.970",
        "SmS\tSm4.00 S4.00\t1.20 +- 0.10\t5.970",
    )
    diff = parse_hsp_export(_write(tmp_path, text))
    (phase,) = diff.phases
    assert phase.params is not None
    assert phase.params.chemical_formula == "SmS"
    assert phase.display_label() == "SmS"
