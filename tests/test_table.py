import pytest

from xrdplot.models import PhaseParams, ValueWithError
from xrdplot.table import _format_cell_parameters, format_space_group


@pytest.mark.parametrize(
    ("input_sg", "expected"),
    [
        ("P 21", "$P2_{1}$"),
        ("P 4/m m m", "$P4/mmm$"),
        ("P 21/m", "$P2_{1}/m$"),
        ("P 21/c", "$P2_{1}/c$"),
        ("I a -3", "$Ia\\bar{3}$"),
        ("F m -3 m", "$Fm\\bar{3}m$"),
        ("P 63/m m c", "$P6_{3}/mmc$"),
        ("R -3 c", "$R\\bar{3}c$"),
        ("P -1", "$P\\bar{1}$"),
        ("P 1 21/c 1", "$P2_{1}/c$"),
        ("P 1 1 21/a", "$P2_{1}/a$"),
        ("P 4 3 2", "$P432$"),
        ("P 2 3", "$P23$"),
        ("R 3 2", "$R32$"),
        ("P 32 2 1", "$P3_{2}21$"),
        ("P3_221", "$P3_{2}21$"),
        ("$P2_1/c$", "$P2_1/c$"),
        ("None", "N/A"),
        ("", "N/A"),
        (None, "N/A"),
    ],
)
def test_format_space_group(input_sg, expected):
    assert format_space_group(input_sg) == expected


def test_format_cell_parameters():
    p = PhaseParams(
        a=ValueWithError(9.19, 0.01),
        b=ValueWithError(16.065, 0.003),
        c=ValueWithError(3.585, 0.002),
        alpha=ValueWithError(90.0, 0.0),
        beta=ValueWithError(101.27, 0.02),
        gamma=ValueWithError(90.0, 0.0),
        Volume=ValueWithError(518.7, 0.5),
    )
    formatted = _format_cell_parameters(p)
    expected = (
        "*a* = 9.19(1) Å<br>"
        "*b* = 16.065(3) Å<br>"
        "*c* = 3.585(2) Å<br>"
        "*β* = 101.27(2)°<br>"
        "*V* = 518.7(5) Å³"
    )
    assert formatted == expected


def test_format_cell_parameters_respects_crystal_system():
    # Ромбическая сингония с a == b (псевдотетрагональная): b обязан выводиться
    p_ortho = PhaseParams(
        a=ValueWithError(5.0, 0.01),
        b=ValueWithError(5.0, 0.01),
        c=ValueWithError(8.0, 0.02),
        SpaceGroup="P n m a",
    )
    assert "*b* = 5.00(1) Å" in _format_cell_parameters(p_ortho)

    # Триклинная P 1: все 6 параметров выводятся без скрытия
    p_triclinic = PhaseParams(
        a=ValueWithError(4.11, 0.01),
        b=ValueWithError(4.12, 0.01),
        c=ValueWithError(7.19, 0.01),
        alpha=ValueWithError(90.0, 0.2),
        beta=ValueWithError(90.0, 0.3),
        gamma=ValueWithError(120.0, 0.1),
        SpaceGroup="P 1",
    )
    formatted_tri = _format_cell_parameters(p_triclinic)
    for token in ("*a* =", "*b* =", "*c* =", "*α* =", "*β* =", "*γ* ="):
        assert token in formatted_tri
