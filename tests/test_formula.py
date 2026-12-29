"""Тесты разбора, сокращения и разметки химических формул фаз."""

from __future__ import annotations

import numpy as np

from xrdplot.formula import empirical_formula, formula_to_math
from xrdplot.models import LabelSource, Phase, PhaseParams


def test_empirical_formula_reduces_ratio_and_preserves_order() -> None:
    assert empirical_formula("Nd2.667 Se4") == "Nd2Se3"
    assert empirical_formula("La80 Se112 O8") == "La10Se14O"
    assert empirical_formula("Y32 Se48") == "Y2Se3"
    assert empirical_formula("La3 Se4") == "La3Se4"
    assert empirical_formula("La2 Se1 O2") == "La2SeO2"
    assert empirical_formula("Chemical Formula Nd10.67 Se16.00") == "Nd2Se3"


def test_empirical_formula_keeps_nonstoichiometric_decimal_ratios() -> None:
    assert empirical_formula("Fe0.95 O1") == "Fe0.95O"
    assert empirical_formula("Fe0.95O1.05") == "Fe0.95O1.05"


def test_empirical_formula_returns_none_for_missing_or_na() -> None:
    assert empirical_formula(None) is None
    assert empirical_formula("") is None
    assert empirical_formula("N/A") is None


def test_formula_to_math_builds_subscripts() -> None:
    assert formula_to_math("Nd2Se3") == "Nd$_2$Se$_3$"
    assert formula_to_math("La10Se14O") == "La$_{10}$Se$_{14}$O"
    assert formula_to_math("Fe0.95O") == "Fe$_{0.95}$O"


def test_phase_display_label_uses_formula_by_default_and_falls_back() -> None:
    phase = Phase(
        phase_id="Phase_1",
        angles=np.array([20.0]),
        pretty_name="My phase",
        params=PhaseParams(chemical_formula="Nd2Se3"),
    )
    assert phase.display_label() == "Nd$_2$Se$_3$"

    phase.label_source = LabelSource.CUSTOM
    assert phase.display_label() == "My phase"

    fallback = Phase(
        phase_id="Phase_2",
        angles=np.array([20.0]),
        pretty_name="Old title",
        params=PhaseParams(chemical_formula=None),
    )
    assert fallback.display_label() == "Old title"
