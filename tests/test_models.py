"""Форматтеры значений с погрешностью.

Нотация проверяется по фактическому выводу ``ValueWithError``: компактная запись
МКО обязана сохранять ровно одну цифру в скобках даже тогда, когда погрешность
округлением переходит в единицу.
"""

from xrdplot.models import ValueWithError


def test_plus_minus_uses_the_error_digit_count():
    assert str(ValueWithError(33.41, 0.4)) == "33.4 ± 0.4"


def test_compact_follows_iucr_notation():
    assert ValueWithError(33.41, 0.4).to_compact() == "33.4(4)"
    assert ValueWithError(330.0, 40.0).to_compact() == "330(40)"


def test_compact_keeps_one_digit_when_error_rounds_up_to_one():
    """0.96 округляется до 1.0 — скобка обязана остаться однозначной."""
    assert ValueWithError(6.67, 0.96).to_compact() == "7(1)"


def test_absent_error_is_a_plain_value():
    assert str(ValueWithError(5.0)) == "5"
    assert ValueWithError(5.0).to_compact() == "5"
    assert str(ValueWithError(5.2)) == "5.2"
    assert ValueWithError(5.2).to_compact() == "5.2"


def test_sig_figs_and_fixed_width():
    assert ValueWithError(5.77).to_sig_figs(2) == "5.8"
    assert ValueWithError(0.64).to_sig_figs(2) == "0.64"
    assert ValueWithError(5.77).to_fixed(2) == "5.77"
