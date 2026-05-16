"""
Пользовательские настройки внешнего вида: цвета, подписи, стили фаз.
"""
from __future__ import annotations

from dataclasses import dataclass



@dataclass
class AxisLabels:
    """Подписи осей и буквы панелей.

    Attributes:
        xlabel:        Подпись оси X.
        ylabel:        Подпись оси Y.
        panel_letters: Строка букв для меток панелей —
                       каждый символ используется по порядку.

    Examples:
        Русский вариант::

            AxisLabels(
                xlabel=r'2$\theta$, град.',
                ylabel='$I$, имп',
                panel_letters='абвгдежзиклмн',
            )

        Английский вариант::

            AxisLabels(
                xlabel=r'2$\theta$, degrees',
                ylabel='$I$, cts',
            )
    """

    xlabel: str = r'2$\theta$, degrees'
    ylabel: str = '$I$, cts'
    panel_letters: str = 'abcdefghijklmnopqrstuvwxyz'


@dataclass
class ProfileColors:
    """Цвета трёх кривых диффрактограмма.

    Attributes:
        obs:  Цвет точек наблюдаемого профиля.
        calc: Цвет линии рассчитанного профиля.
        diff: Цвет разностной кривой.

    Examples:
        ::

            ProfileColors(obs='navy', calc='crimson', diff='dimgray')
    """

    obs: str = 'black'
    calc: str = 'red'
    diff: str = 'gray'


@dataclass
class PhaseStyle:
    """Стиль отображения одной фазы в легенде и на графике.

    Attributes:
        label: Отображаемое имя (поддерживает LaTeX).
               Если ``None``, используется ``phase_id`` из файла.
        color: Цвет маркеров Брэгга и строки легенды.
               Если ``None``, назначается автоматически из цветового цикла.

    Examples:
        ::

            PhaseStyle(
                label=r'La$_2$O$_3$: Yb$^{3+}$, Er$^{3+}$',
                color='steelblue',
            )
    """

    label: str | None = None
    color: tuple | str | None = None
