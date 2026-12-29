"""Химические формулы фаз: разбор, сокращение и разметка подстрочных индексов."""

from __future__ import annotations

import re
from dataclasses import dataclass

_ELEMENT_TERM_RE = re.compile(r"([A-Z][a-z]?)\s*([0-9]+(?:[.,][0-9]+)?)?")
_FORMULA_PREFIX_RE = re.compile(r"^\s*(?:chemical\s+formula|formula)\s*:?\s*", re.IGNORECASE)
_MAX_EMPIRICAL_MULTIPLIER = 8
_RATIO_TOLERANCE = 0.02
_DECIMAL_PLACES = 2
_ONE = 1.0
_EPSILON = 1e-9


@dataclass(frozen=True)
class FormulaTerm:
    """Один член химической формулы: элемент и его коэффициент."""

    element: str
    count: float


def _format_coefficient(value: float) -> str:
    """Форматирует коэффициент компактно, не более чем с двумя знаками после точки."""
    rounded = round(value, _DECIMAL_PLACES)
    if abs(rounded - _ONE) < _EPSILON:
        return ""
    if abs(rounded - round(rounded)) < _EPSILON:
        return str(round(rounded))
    return f"{rounded:.{_DECIMAL_PLACES}f}".rstrip("0").rstrip(".")


def parse_formula(raw: str | None) -> tuple[FormulaTerm, ...]:
    """Разбирает строку химической формулы, сохраняя порядок элементов источника."""
    if raw is None:
        return ()
    text = raw.strip()
    if not text or text.upper() == "N/A":
        return ()
    text = _FORMULA_PREFIX_RE.sub("", text, count=1)
    merged: dict[str, float] = {}
    order: list[str] = []
    for match in _ELEMENT_TERM_RE.finditer(text):
        element = match.group(1)
        raw_count = match.group(2)
        count = float(raw_count.replace(",", ".")) if raw_count else _ONE
        if count <= 0:
            continue
        if element not in merged:
            order.append(element)
            merged[element] = 0.0
        merged[element] += count
    return tuple(FormulaTerm(element=element, count=merged[element]) for element in order)


def _reduced_terms(terms: tuple[FormulaTerm, ...]) -> tuple[FormulaTerm, ...]:
    """Сокращает отношение коэффициентов до эмпирической формулы в пределах допуска."""
    min_count = min(term.count for term in terms)
    ratios = [term.count / min_count for term in terms]
    for multiplier in range(1, _MAX_EMPIRICAL_MULTIPLIER + 1):
        scaled = [ratio * multiplier for ratio in ratios]
        rounded = [round(value) for value in scaled]
        if all(
            target >= 1 and abs(value - target) <= _RATIO_TOLERANCE
            for value, target in zip(scaled, rounded, strict=True)
        ):
            return tuple(
                FormulaTerm(element=term.element, count=float(target))
                for term, target in zip(terms, rounded, strict=True)
            )
    return tuple(FormulaTerm(element=term.element, count=round(term.count, _DECIMAL_PLACES)) for term in terms)


def empirical_formula(raw: str | None) -> str | None:
    """Возвращает компактную эмпирическую формулу либо ``None`` для пустого входа."""
    terms = parse_formula(raw)
    if not terms:
        return None
    reduced = _reduced_terms(terms)
    parts = [f"{term.element}{_format_coefficient(term.count)}" for term in reduced]
    result = "".join(parts)
    return result or None


def formula_to_math(plain: str) -> str:
    """Преобразует плоскую формулу в math-разметку с подстрочными коэффициентами."""
    terms = parse_formula(plain)
    if not terms:
        return plain
    parts: list[str] = []
    for term in terms:
        coefficient = _format_coefficient(term.count)
        if not coefficient:
            parts.append(term.element)
        elif len(coefficient) == 1:
            parts.append(f"{term.element}$_{coefficient}$")
        else:
            parts.append(f"{term.element}$_{{{coefficient}}}$")
    return "".join(parts)
