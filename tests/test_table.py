import pytest
from xrdplot.models import PhaseParams, ValueWithError
from xrdplot.table import _format_cell_parameters, format_space_group


@pytest.mark.parametrize(
    "input_sg,expected",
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
