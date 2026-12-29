"""Доменные модели пакета xrdplot."""

from __future__ import annotations

import functools
import logging
import math
from dataclasses import dataclass, field
from enum import StrEnum
from typing import TYPE_CHECKING

from xrdplot.formula import formula_to_math

if TYPE_CHECKING:
    import numpy as np

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ValueWithError:
    value: float
    error: float | None = None

    def __str__(self) -> str:
        """Возвращает строковое представление ``value ± error``."""
        if self.error is None or self.error == 0.0:
            if self.value == int(self.value):
                return f"{int(self.value)}"
            return f"{self.value}"
        try:
            sig = -math.floor(math.log10(abs(self.error)))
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
            if self.value == int(self.value):
                return f"{int(self.value)}"
            return f"{self.value}"
        try:
            # 1. Определяем начальную позицию округления
            sig = -math.floor(math.log10(abs(self.error)))
            r_err = round(self.error, sig)

            # 2. Если ошибка округлилась вверх (напр. 0.96 -> 1.0),
            # сдвигаем позицию, чтобы в скобках осталась одна цифра
            if r_err > 0:
                new_sig = -math.floor(math.log10(abs(r_err)))
                if new_sig < sig:
                    sig = new_sig
                    r_err = round(self.error, sig)

            r_val = round(self.value, sig)

            if sig <= 0:
                # Погрешность >= 1: оба числа целые, скобка в тех же единицах,
                # что и последний разряд целого числа (330 ± 40 → "330(40)").
                return f"{int(r_val)}({round(r_err)})"
            # Погрешность < 1: форматируем с sig знаками после точки
            # Пример: value=33.41, error=0.4, sig=1
            #   val_str="33.4", err_digit=4 → "33.4(4)"
            val_str = f"{r_val:.{sig}f}"
            err_digit = round(r_err * 10**sig)
            return f"{val_str}({err_digit})"
        except (ValueError, OverflowError):
            return f"{self.value}"

    def to_sig_figs(self, n: int = 2) -> str:
        """Форматирует значение с n значащими цифрами."""
        if self.value == 0:
            return "0"
        try:
            mag = math.floor(math.log10(abs(self.value)))
            decimals = n - 1 - mag
            if decimals <= 0:
                val = round(self.value, decimals)
                return f"{val:.0f}"
            return f"{self.value:.{decimals}f}"
        except (ValueError, OverflowError):
            return f"{self.value}"

    def to_fixed(self, decimals: int = 2) -> str:
        """Форматирует значение с фиксированным количеством знаков после запятой."""
        return f"{self.value:.{decimals}f}"


@dataclass(frozen=True)
class RefinementStats:
    Rwp: ValueWithError | None = None
    Rp: ValueWithError | None = None
    Rexp: ValueWithError | None = None
    GOF: ValueWithError | None = None


@functools.lru_cache(maxsize=256)
def get_crystal_system(spacegroup_str: str) -> str:
    """Определяет кристаллическую систему по символу пространственной группы.

    Использует предрассчитанные таблицы pymatgen.SYMM_DATA для мгновенного
    поиска O(1) без тяжелой инициализации матриц симметрии.
    """
    clean_sg = spacegroup_str.strip()
    try:
        from pymatgen.symmetry.groups import SYMM_DATA

        enc = SYMM_DATA.get("space_group_encoding", {})
        pg_map = SYMM_DATA.get("point_group_crystal_system_map", {})
        data = enc.get(clean_sg) or enc.get(clean_sg.replace(" ", ""))
        if data and "point_group" in data and data["point_group"] in pg_map:
            return str(pg_map[data["point_group"]]).lower()
    except (ImportError, KeyError, TypeError, ValueError) as exc:
        logger.debug("SYMM_DATA lookup skipped for %r: %s", clean_sg, exc)

    try:
        from pymatgen.symmetry.groups import SpaceGroup

        return SpaceGroup(clean_sg).crystal_system.lower()
    except (ImportError, KeyError, TypeError, ValueError):
        return "triclinic"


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
    # Молярная масса одной формульной единицы (M_cell / Z), приведённая парсерами.
    FormulaMass: ValueWithError | None = None
    SpaceGroup: str | None = None
    chemical_formula: str | None = None

    def get_volume_with_error(self) -> ValueWithError | None:
        """Рассчитывает погрешность объёма через pymatgen и uncertainties (методика IUCr)."""
        import warnings

        import uncertainties.umath as um
        from uncertainties import ufloat

        if not all([self.a, self.b, self.c, self.alpha, self.beta, self.gamma]) or not self.SpaceGroup:
            return self.Volume

        # Проверка для mypy (уже гарантирована all() выше, но mypy нужен явный cast или check)
        if (
            self.a is None
            or self.b is None
            or self.c is None
            or self.alpha is None
            or self.beta is None
            or self.gamma is None
        ):
            return self.Volume

        # 1. Определяем кристаллическую систему
        system = get_crystal_system(self.SpaceGroup)

        with warnings.catch_warnings():
            # Подавляем предупреждение о std_dev=0 для констант
            warnings.filterwarnings("ignore", category=UserWarning, message=".*std_dev==0.*")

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
            elif system == "hexagonal":
                b_eff, c_eff = ua, uc
                ar_eff, br_eff = math.radians(90), math.radians(90)
                gr_eff = math.radians(120)
            elif system == "trigonal":
                is_rhombohedral = math.isclose(self.a.value, self.c.value, rel_tol=1e-4) and not math.isclose(
                    self.alpha.value, 90.0, abs_tol=1e-2
                )
                if is_rhombohedral:
                    b_eff, c_eff = ua, ua
                    ar_eff, br_eff, gr_eff = uar, uar, uar
                else:
                    b_eff, c_eff = ua, uc
                    ar_eff, br_eff = math.radians(90), math.radians(90)
                    gr_eff = math.radians(120)
            elif system == "orthorhombic":
                b_eff, c_eff = ub, uc
                ar_eff, br_eff, gr_eff = math.radians(90), math.radians(90), math.radians(90)
            elif system == "monoclinic":
                b_eff, c_eff = ub, uc
                if not math.isclose(self.gamma.value, 90.0, abs_tol=1e-2):
                    ar_eff, br_eff = math.radians(90), math.radians(90)
                    gr_eff = ugr
                elif not math.isclose(self.alpha.value, 90.0, abs_tol=1e-2):
                    br_eff, gr_eff = math.radians(90), math.radians(90)
                    ar_eff = uar
                else:
                    ar_eff, gr_eff = math.radians(90), math.radians(90)
                    br_eff = ubr
            else:  # triclinic
                b_eff, c_eff = ub, uc
                ar_eff, br_eff, gr_eff = uar, ubr, ugr

            # 3. Общая формула объема
            # V = abc * sqrt(1 - cos^2a - cos^2b - cos^2g + 2*cosa*cosb*cosg)
            ca, cb, cg = um.cos(ar_eff), um.cos(br_eff), um.cos(gr_eff)
            term = 1 - ca**2 - cb**2 - cg**2 + 2 * ca * cb * cg

            # Мы используем значение объема из HSP, но погрешность берем из расчета
            u_vol = ua * b_eff * c_eff * um.sqrt(term)

            err = u_vol.std_dev
            if err == 0.0:
                err = None

            return ValueWithError(self.Volume.value if self.Volume else u_vol.nominal_value, err)


class LabelSource(StrEnum):
    """Источник отображаемой подписи фазы."""

    FORMULA = "formula"
    CUSTOM = "custom"


@dataclass
class Phase:
    phase_id: str
    angles: np.ndarray
    pretty_name: str | None = None
    color: tuple | str | None = None
    params: PhaseParams | None = None
    label_source: LabelSource = LabelSource.FORMULA

    def display_label(self) -> str:
        """Возвращает подпись фазы по выбранному источнику с fallback на прежнее имя."""
        if self.label_source is LabelSource.CUSTOM:
            return self.pretty_name or self.phase_id
        if self.params is not None and self.params.chemical_formula:
            return formula_to_math(self.params.chemical_formula)
        return self.pretty_name or self.phase_id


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
    """Один диффрактограмм: точки профиля, фазы и статистика уточнения.

    ``sigma`` — поточечная стандартная неопределённость наблюдаемых отсчётов,
    в тех же единицах, что ``i_obs``. Поле необязательное: выгрузки схемы 2.0 её
    не содержат, а схема 2.1 пишет необязательную колонку ``ObservedESD`` — только
    если σ есть у каждой точки. Когда σ не задана, полоса ±3σ строится по
    пуассоновской оценке ``sqrt(i_obs)`` — см. ``Plot.__init__``.
    """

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
    sigma: np.ndarray | None = None

    def calculate_mole_percentages(self) -> dict[str, ValueWithError]:
        """Рассчитывает мольные проценты фаз по весовым долям и формульным массам.

        Returns:
            Словарь {phase_id: ValueWithError} с мольными процентами.
            Если пересчёт невозможен, возвращает пустой словарь.
        """
        import warnings

        from uncertainties import ufloat

        # Собираем фазы, у которых есть весовой процент
        target_phases = [phase for phase in self.phases if phase.params and phase.params.Weight_Percentage is not None]
        if not target_phases:
            return {}

        # Проверяем, что у всех этих фаз есть FormulaMass
        for phase in target_phases:
            if not phase.params or phase.params.FormulaMass is None:
                return {}

        with warnings.catch_warnings():
            # Подавляем предупреждение о std_dev=0 для формульных масс / весов без погрешности
            warnings.filterwarnings("ignore", category=UserWarning, message=".*std_dev==0.*")

            u_moles = {}
            for phase in target_phases:
                if phase.params is None:
                    continue
                w = phase.params.Weight_Percentage
                m = phase.params.FormulaMass
                if w is None or m is None:
                    continue
                u_w = ufloat(w.value, w.error or 0.0)
                u_m = ufloat(m.value, m.error or 0.0)
                u_moles[phase.phase_id] = u_w / u_m

            total_moles = sum(u_moles.values())
            if total_moles.nominal_value == 0.0:
                return {}

            result = {}
            for phase_id, u_mol in u_moles.items():
                u_pct = (u_mol / total_moles) * 100.0
                err = u_pct.std_dev
                if err == 0.0:
                    err = None
                result[phase_id] = ValueWithError(u_pct.nominal_value, err)

            return result
