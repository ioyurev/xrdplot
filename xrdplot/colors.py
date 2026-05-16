"""
Глобальный реестр цветов фаз.
"""
from __future__ import annotations

import itertools

import matplotlib.pyplot as plt

_TAB10: tuple = plt.cm.tab10.colors  # type: ignore[attr-defined]


def _fresh_cycle() -> itertools.cycle:
    return itertools.cycle(_TAB10)


_cycle = _fresh_cycle()


def next_color() -> tuple:
    """Возвращает следующий цвет из цикла tab10."""
    return next(_cycle)


def reset() -> None:
    """Сбрасывает цветовой цикл на начало."""
    global _cycle
    _cycle = _fresh_cycle()


def color_for(phase_id: str, registry: dict[str, tuple | str]) -> tuple | str:
    """Возвращает цвет фазы, регистрируя его при первом обращении.

    Args:
        phase_id: Идентификатор фазы.
        registry: Общий изменяемый словарь ``{phase_id: color}``.

    Returns:
        Цвет из ``registry`` или новый из цикла tab10.
    """
    if phase_id not in registry:
        registry[phase_id] = _TAB10[len(registry) % len(_TAB10)]
    return registry[phase_id]
