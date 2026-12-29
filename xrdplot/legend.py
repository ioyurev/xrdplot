"""Разбор строки положения легенды matplotlib вне осей."""

from __future__ import annotations


def parse_outside_legend_loc(loc: str, offset: float = 0.02) -> tuple[tuple[float, float], str] | None:
    """Парсит строку положения легенды снаружи ('outside <side> <align>' или 'outside <align> <side>')
    и возвращает кортеж (bbox_to_anchor, real_loc).

    Поддерживает стандартный синтаксис matplotlib 3.11+.
    """
    if not isinstance(loc, str) or not loc.startswith("outside"):
        return None

    parts = loc.split()
    if len(parts) < 3:
        return None

    # Игнорируем слово 'outside' и приводим к нижнему регистру
    first_word, second_word = parts[1:3]
    w1, w2 = first_word.lower(), second_word.lower()

    sides = {"left", "right", "upper", "lower"}
    if w1 in sides:
        side, align = w1, w2
    elif w2 in sides:
        side, align = w2, w1
    else:
        return None

    if side == "right":
        x = 1.0 + offset
        if align == "upper":
            return (x, 1.0), "upper left"
        if align == "center":
            return (x, 0.5), "center left"
        if align == "lower":
            return (x, 0.0), "lower left"

    elif side == "left":
        x = -offset - 0.22
        if align == "upper":
            return (x, 1.0), "upper right"
        if align == "center":
            return (x, 0.5), "center right"
        if align == "lower":
            return (x, 0.0), "lower right"

    elif side == "upper":
        y = 1.0 + offset
        if align == "left":
            return (0.0, y), "lower left"
        if align == "center":
            return (0.5, y), "lower center"
        if align == "right":
            return (1.0, y), "lower right"

    elif side == "lower":
        y = -offset
        if align == "left":
            return (0.0, y), "upper left"
        if align == "center":
            return (0.5, y), "upper center"
        if align == "right":
            return (1.0, y), "upper right"

    return None
