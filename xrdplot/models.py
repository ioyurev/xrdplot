"""
Доменные модели пакета xrdplot.

Этот модуль не зависит от matplotlib и файловой системы.
Все остальные модули работают с типами, определёнными здесь.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import NamedTuple

import numpy as np


@dataclass(frozen=True)
class ValueWithError:
    """Физическая величина с погрешностью.

    Поддерживает умное округление: значение округляется до той же
    значащей цифры, что и погрешность.

    Attributes:
        value: Числовое значение величины.
        error: Абсолютная погрешность. ``None`` означает «погрешность
            не определена».

    Examples:
        >>> v = ValueWithError(3.14159, 0.002)
        >>> str(v)
        '3.142 ± 0.002'
        >>> v.to_compact()
        '3.14(2)'
    """

    value: float
    error: float | None = None

    def __str__(self) -> str:
        """Возвращает строку вида ``'3.142 ± 0.002'``.

        Оба числа округляются до значащей цифры погрешности.
        Если погрешность целочисленная (≥ 1), возвращает целые числа.

        Returns:
            Отформатированная строка с погрешностью или просто
            ``str(value)``, если погрешность не задана.
        """
        if self.error is None or self.error == 0.0:
            return f"{self.value}"
        try:
            sig = -int(math.floor(math.log10(abs(self.error))))
            r_err = round(self.error, sig)
            r_val = round(self.value, sig)
            if sig <= 0:
                return f"{int(r_val)} ± {int(r_err)}"
            return f"{r_val:.{sig}f} ± {r_err:.{sig}f}"
        except (ValueError, OverflowError):
            return f"{self.value} ± {self.error}"

    def to_compact(self) -> str:
        """Возвращает компактную нотацию вида ``'3.14(2)'``.

        Последняя цифра значения заменяется записью погрешности
        в скобках, как принято в кристаллографических публикациях.

        Returns:
            Компактная строка или просто ``str(value)``,
            если погрешность не задана или вызывает ошибку.

        Examples:
            >>> ValueWithError(12.345, 0.008).to_compact()
            '12.34(8)'
            >>> ValueWithError(1200, 50).to_compact()
            '1(2)00'
        """
        if self.error is None or self.error == 0.0:
            return f"{self.value}"
        try:
            sig = -int(math.floor(math.log10(abs(self.error))))
            r_val = round(self.value, sig)
            if sig <= 0:
                s = str(int(r_val))
                idx = len(s) - 1 + sig
                if idx >= 0:
                    return s[:idx] + f"({s[idx]})" + s[idx + 1:]
                return f"({s})"
            s = f"{r_val:.{sig}f}"
            return s[:-1] + f"({s[-1]})"
        except (ValueError, OverflowError):
            return f"{self.value}"


@dataclass(frozen=True)
class RefinementStats:
    """Глобальные статистики рефайнмента по Ритвельду.

    Attributes:
        Rwp:  Взвешенный профильный R-фактор, %.
        Rp:   Профильный R-фактор, %.
        Rexp: Ожидаемый R-фактор, %.
        GOF:  Goodness of fit (= Rwp / Rexp).
    """

    Rwp: ValueWithError | None = None
    Rp: ValueWithError | None = None
    Rexp: ValueWithError | None = None
    GOF: ValueWithError | None = None


@dataclass(frozen=True)
class PhaseParams:
    """Параметры кристаллической фазы из рефайнмента.

    Attributes:
        RBragg:            R-фактор Брэгга для фазы, %.
        a:                 Параметр элементарной ячейки *a*, Å.
        b:                 Параметр элементарной ячейки *b*, Å.
        c:                 Параметр элементарной ячейки *c*, Å.
        Volume:            Объём элементарной ячейки, Å³.
        Weight_Percentage: Массовая доля фазы, %.
        SpaceGroup:        Символ Германа–Могена пространственной группы.
    """

    RBragg: ValueWithError | None = None
    a: ValueWithError | None = None
    b: ValueWithError | None = None
    c: ValueWithError | None = None
    Volume: ValueWithError | None = None
    Weight_Percentage: ValueWithError | None = None
    SpaceGroup: str | None = None


class BraggAngles(NamedTuple):
    """Набор углов Брэгга одной фазы для нанесения отметок.

    Attributes:
        angles:     Массив положений рефлексов (2θ, градусы).
        assignment: Отображаемое имя фазы (может содержать LaTeX).
        color:      RGB-кортеж цвета маркеров.
        hkl:        Индексы Миллера (``nan``, если не известны).
        phase_id:   Оригинальный идентификатор фазы из файла экспорта.
    """

    angles: np.ndarray
    assignment: str
    color: tuple
    hkl: np.ndarray
    phase_id: str = ""


class XRDData(NamedTuple):
    """Полный набор данных одного диффрактограмма.

    Все массивы имеют одинаковую длину *N* (число точек съёмки).

    Attributes:
        x:             Углы 2θ, градусы; форма ``(N,)``.
        i_obs:         Наблюдаемая интенсивность; форма ``(N,)``.
        i_calc:        Рассчитанная интенсивность; форма ``(N,)``.
        i_bkg:         Фон; форма ``(N,)``.
        bragg_series:  Список серий отметок Брэгга (по одной на фазу).
        stats:         Глобальные статистики рефайнмента или ``None``.
        phase_params:  Словарь ``{phase_id: PhaseParams}`` или ``None``.
    """

    x: np.ndarray
    i_obs: np.ndarray
    i_calc: np.ndarray
    i_bkg: np.ndarray
    bragg_series: list[BraggAngles]
    stats: RefinementStats | None = None
    phase_params: dict[str, PhaseParams] | None = None
