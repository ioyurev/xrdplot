"""Раскраска фаз палитрой ``tab10``."""

from __future__ import annotations

import matplotlib.pyplot as plt

_TAB10: tuple = plt.cm.tab10.colors  # type: ignore[attr-defined]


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
