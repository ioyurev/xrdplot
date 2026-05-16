"""
Доменные модели и стили пакета xrdplot.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import NamedTuple

import numpy as np


@dataclass(frozen=True)
class ValueWithError:
    value: float
    error: float | None = None

    def __str__(self) -> str:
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
    Rwp: ValueWithError | None = None
    Rp: ValueWithError | None = None
    Rexp: ValueWithError | None = None
    GOF: ValueWithError | None = None


@dataclass(frozen=True)
class PhaseParams:
    RBragg: ValueWithError | None = None
    a: ValueWithError | None = None
    b: ValueWithError | None = None
    c: ValueWithError | None = None
    Volume: ValueWithError | None = None
    Weight_Percentage: ValueWithError | None = None
    SpaceGroup: str | None = None


class BraggAngles(NamedTuple):
    angles: np.ndarray
    assignment: str
    color: tuple | str
    hkl: np.ndarray
    phase_id: str = ""


class XRDData(NamedTuple):
    x: np.ndarray
    i_obs: np.ndarray
    i_calc: np.ndarray
    i_bkg: np.ndarray
    bragg_series: list[BraggAngles]
    stats: RefinementStats | None = None
    phase_params: dict[str, PhaseParams] | None = None


@dataclass
class PhaseStyle:
    """Имя и цвет одной фазы в легенде.

    Args:
        label:          Отображаемое имя (поддерживает LaTeX).
                        ``None`` → идентификатор из файла.
        color:          Цвет маркеров и строки легенды.
                        ``None`` → автоматически из цветового цикла.
        show_weight:    Показывать массовую долю в легенде.
                        ``None`` → использовать глобальную настройку.

    Examples:
        >>> PhaseStyle(label=r'Gd$_2$O$_3$', color='steelblue')
        >>> PhaseStyle(label=r'Gd(OH)$_3$', show_weight=False)
    """

    label: str | None = None
    color: tuple | str | None = None
    show_weight: bool | None = None


@dataclass
class ProfileColors:
    """Цвета трёх кривых диффрактограмма.

    Args:
        obs:  Цвет точек наблюдаемого профиля.
        calc: Цвет линии рассчитанного профиля.
        diff: Цвет разностной кривой.

    Examples:
        >>> ProfileColors(obs='navy', calc='crimson', diff='dimgray')
    """

    obs: str = 'black'
    calc: str = 'red'
    diff: str = 'gray'
