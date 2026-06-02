"""
Доменные модели пакета xrdplot.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field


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
        """Компактная нотация МКО: 33.4(4), 6.7(7), 3.3(3).

        Погрешность приводится к 1 значащей цифре.
        Эта цифра помещается в скобки на позиции последней цифры значения.
        """
        if self.error is None or self.error == 0.0:
            return f"{self.value}"
        try:
            # 1. Определяем начальную позицию округления
            sig = -int(math.floor(math.log10(abs(self.error))))
            r_err = round(self.error, sig)

            # 2. Если ошибка округлилась вверх (напр. 0.96 -> 1.0),
            # сдвигаем позицию, чтобы в скобках осталась одна цифра
            if r_err > 0:
                new_sig = -int(math.floor(math.log10(abs(r_err))))
                if new_sig < sig:
                    sig = new_sig
                    r_err = round(self.error, sig)

            r_val = round(self.value, sig)

            if sig <= 0:
                # Погрешность >= 1: оба числа целые
                # Пример: value=330, error=40, sig=-1
                #   r_err=40, err_digit=4 → "330(4)"
                err_digit = int(round(r_err * 10 ** sig))
                return f"{int(r_val)}({err_digit})"
            else:
                # Погрешность < 1: форматируем с sig знаками после точки
                # Пример: value=33.41, error=0.4, sig=1
                #   val_str="33.4", err_digit=4 → "33.4(4)"
                val_str = f"{r_val:.{sig}f}"
                err_digit = int(round(r_err * 10 ** sig))
                return f"{val_str}({err_digit})"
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
    alpha: ValueWithError | None = None
    beta: ValueWithError | None = None
    gamma: ValueWithError | None = None
    Volume: ValueWithError | None = None
    Weight_Percentage: ValueWithError | None = None
    SpaceGroup: str | None = None

    def get_volume_with_error(self) -> ValueWithError | None:
        """
        Рассчитывает погрешность объема, используя pymatgen для определения симметрии
        и uncertainties для строгого распространения ошибок (аналог методики IUCr).
        """
        from pymatgen.symmetry.groups import SpaceGroup
        from uncertainties import ufloat  # type: ignore
        import uncertainties.umath as um  # type: ignore

        if not all([self.a, self.b, self.c, self.alpha, self.beta, self.gamma]) or not self.SpaceGroup:
            return self.Volume

        # Проверка для mypy (уже гарантирована all() выше, но mypy нужен явный cast или check)
        if self.a is None or self.b is None or self.c is None or \
           self.alpha is None or self.beta is None or self.gamma is None:
            return self.Volume

        try:
            # 1. Определяем кристаллическую систему
            sg = SpaceGroup(self.SpaceGroup)
            system = sg.crystal_system.lower()
        except Exception:
            # Если группа не распознана, считаем как триклинную (все параметры независимы)
            system = "triclinic"

        # 2. Создаем независимые переменные с погрешностями (ufloat)
        # Согласно симметрии, некоторые параметры могут быть связаны
        ua = ufloat(self.a.value, self.a.error or 0.0)
        ub = ufloat(self.b.value, self.b.error or 0.0)
        uc = ufloat(self.c.value, self.c.error or 0.0)
        
        uar = um.radians(ufloat(self.alpha.value, self.alpha.error or 0.0))
        ubr = um.radians(ufloat(self.beta.value, self.beta.error or 0.0))
        ugr = um.radians(ufloat(self.gamma.value, self.gamma.error or 0.0))

        # Применяем ограничения симметрии
        if system == "cubic":
            b_eff, c_eff = ua, ua
            ar_eff, br_eff, gr_eff = math.radians(90), math.radians(90), math.radians(90)
        elif system == "tetragonal":
            b_eff, c_eff = ua, uc
            ar_eff, br_eff, gr_eff = math.radians(90), math.radians(90), math.radians(90)
        elif system == "hexagonal" or system == "trigonal":
            # Для гексагональной b=a, gamma=120
            b_eff, c_eff = ua, uc
            ar_eff, br_eff = math.radians(90), math.radians(90)
            gr_eff = math.radians(120)
        elif system == "orthorhombic":
            b_eff, c_eff = ub, uc
            ar_eff, br_eff, gr_eff = math.radians(90), math.radians(90), math.radians(90)
        elif system == "monoclinic":
            # Обычно фиксированы alpha=gamma=90, beta уточняется
            b_eff, c_eff = ub, uc
            ar_eff, gr_eff = math.radians(90), math.radians(90)
            br_eff = ubr
        else: # triclinic
            b_eff, c_eff = ub, uc
            ar_eff, br_eff, gr_eff = uar, ubr, ugr

        # 3. Общая формула объема
        # V = abc * sqrt(1 - cos^2a - cos^2b - cos^2g + 2*cosa*cosb*cosg)
        ca, cb, cg = um.cos(ar_eff), um.cos(br_eff), um.cos(gr_eff)
        term = 1 - ca**2 - cb**2 - cg**2 + 2*ca*cb*cg
        
        # Мы используем значение объема из HSP, но погрешность берем из расчета
        u_vol = ua * b_eff * c_eff * um.sqrt(term)
        
        return ValueWithError(self.Volume.value if self.Volume else u_vol.nominal_value, u_vol.std_dev)


@dataclass
class Phase:
    phase_id: str
    angles: np.ndarray
    pretty_name: str | None = None
    color: tuple | str | None = None
    params: PhaseParams | None = None


@dataclass(frozen=True)
class InsetSettings:
    """Настройки отображения увеличенного фрагмента (врезки).

    Args:
        xlim:             Диапазон 2θ (в градусах) для отображения на врезке.
        bounds:           Координаты и размеры врезки (x0, y0, width, height) 
                          в относительных единицах осей основного графика (от 0.0 до 1.0).
                          x0, y0 — положение левого нижнего угла;
                          width, height — относительные ширина и высота.
        show_diff:        Флаг отображения разностной кривой на врезке.
        show_bragg:       Флаг отображения штрихов Брэгга на врезке.
        show_yticklabels: Флаг отображения числовых подписей по оси Y на врезке.
        show_xticklabels: Флаг отображения числовых подписей по оси X на врезке.
        show_yticks:      Флаг отображения делений (тиков) по оси Y на врезке.
        show_xticks:      Флаг отображения делений (тиков) по оси X на врезке.
        ymax_offset:      Дополнительный вертикальный зазор над пиками по оси Y на врезке.
    """
    xlim: tuple[float, float]
    bounds: tuple[float, float, float, float] = (0.5, 0.45, 0.45, 0.45)
    show_diff: bool = False
    show_bragg: bool = False
    show_yticklabels: bool = False
    show_xticklabels: bool = False
    show_yticks: bool = False
    show_xticks: bool = False
    ymax_offset: float | None = None


@dataclass
class Diffractogram:
    x: np.ndarray
    i_obs: np.ndarray
    i_calc: np.ndarray
    i_bkg: np.ndarray | None = None
    phases: list[Phase] = field(default_factory=list)
    stats: RefinementStats | None = None
    title: str | None = None
    inset: InsetSettings | None = None
    legend_fontsize: float | None = None
    ymax_offset: float | None = None



