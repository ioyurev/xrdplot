"""
Глобальный реестр цветов фаз.

Отдельный модуль нужен потому, что состояние цветов должно быть общим
между парсером и (в будущем) GUI-инспектором фаз.
"""
from __future__ import annotations

import itertools
import matplotlib.pyplot as plt

# stubs не экспортируют named colormaps как атрибуты cm
_TAB10: tuple = plt.cm.tab10.colors  # type: ignore[attr-defined]


def _fresh_cycle() -> itertools.cycle:
    return itertools.cycle(_TAB10)


_cycle = _fresh_cycle()


def next_color() -> tuple:
    return next(_cycle)


def reset() -> None:
    global _cycle
    _cycle = _fresh_cycle()


def color_for(
    phase_id: str,
    registry: dict[str, tuple],
) -> tuple:
    """
    Возвращает цвет для phase_id, записывая его в registry при первом обращении.
    registry — мутируемый словарь, который живёт снаружи (в build_figure или сессии GUI).
    """
    if phase_id not in registry:
        registry[phase_id] = _TAB10[len(registry) % len(_TAB10)]
    return registry[phase_id]
