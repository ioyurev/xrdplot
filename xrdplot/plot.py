"""
Класс Plot — вся matplotlib-логика одного диффрактограмма.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from typing import TYPE_CHECKING, Any, NamedTuple, cast

import numpy as np
from matplotlib.axes import Axes
from matplotlib.lines import Line2D

from xrdplot.models import Diffractogram

if TYPE_CHECKING:
    from xrdplot.render import LegendLoc, Settings

logger = logging.getLogger(__name__)


class LayoutParams(NamedTuple):
    max_height: float
    depth_below: float
    data_baseline: float  # вертикальный сдвиг obs+calc над diff
    bragg_top_start: float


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


class Plot:
    def __init__(
        self,
        ax: Axes,
        diffractogram: Diffractogram,
        normalize: bool = False,
        subtract_background: bool = False,
        yscale: Callable[[np.ndarray], np.ndarray] | None = None,
        show_weight: bool = True,
        show_rb: bool = False,
        gap_by_last_degrees: float | None = None,
        show_sigma_band: bool = False,
        sigma_band_multiplier: float = 3.0,
        sigma_band_color: str = "gray",
        sigma_band_alpha: float = 0.25,
    ) -> None:
        self.ax = ax
        self.diffractogram = diffractogram
        self.show_weight = show_weight
        self.show_rb = show_rb
        self.show_sigma_band = show_sigma_band
        self.sigma_band_multiplier = sigma_band_multiplier
        self.sigma_band_color = sigma_band_color
        self.sigma_band_alpha = sigma_band_alpha
        self._yscale = yscale

        if show_sigma_band and yscale is not None:
            logger.warning(
                "show_sigma_band is defined only on a linear intensity axis; the band "
                "is not drawn because yscale is set"
            )

        obs = diffractogram.i_obs.copy().astype(float)

        # σ счётной статистики относится к измеренным отсчётам, поэтому берётся из
        # исходного i_obs — до вычитания фона (константа разброс не меняет), до
        # нормировки и до yscale (в логарифме остаток вокруг нуля не определён).
        # Экспорт HighScore Plus поточечных неопределённостей не несёт, поэтому
        # при отсутствии sigma используется пуассоновская оценка sqrt(Y_obs).
        sigma = (
            diffractogram.sigma.astype(float).copy()
            if diffractogram.sigma is not None
            else np.sqrt(np.maximum(obs, 1.0))
        )
        if sigma.shape != obs.shape:
            raise ValueError(f"sigma has shape {sigma.shape}, but the profile has {obs.shape}")
        calc = diffractogram.i_calc.copy().astype(float)
        bkg = diffractogram.i_bkg.copy().astype(float) if diffractogram.i_bkg is not None else np.zeros_like(obs)

        if subtract_background:
            if diffractogram.i_bkg is not None:
                obs -= bkg
                calc -= bkg
            else:
                logger.warning(
                    "subtract_background is True, but no background data (i_bkg is None). Skipping subtraction."
                )

        self.scale_factor = 1.0
        if obs.size > 0:
            max_val = float(np.max(obs))
            if normalize and max_val != 0:
                self.scale_factor = max_val
                obs /= self.scale_factor
                calc /= self.scale_factor

        if yscale is not None:
            obs = yscale(obs)
            calc = yscale(calc)

        self.i_obs = obs
        self.i_calc = calc
        # σ уже в единицах отображаемого профиля: нормировка учтена через scale_factor
        self.sigma = sigma / self.scale_factor

        # diff всегда в исходных единицах, без дополнительного сдвига
        self.i_diff = obs - calc

        # Расчет span для зазора с возможностью маскирования по последним N градусам
        if gap_by_last_degrees is not None and obs.size > 0:
            x_data = diffractogram.x
            x_max = float(np.max(x_data))
            mask = x_data >= (x_max - gap_by_last_degrees)
            if np.any(mask):
                obs_masked = obs[mask]
                span = float(np.max(obs_masked) - np.min(obs_masked))
            else:
                span = float(np.max(obs) - np.min(obs))
        else:
            span = float(np.max(obs) - np.min(obs))

        self.gap = 0.05 * span
        self.tick_height = 0.04 * span
        self.tick_row_gap = 0.2 * self.tick_height

    def calculate_layout(
        self,
        show_diff: bool = False,
        show_bragg: bool = False,
        force_baseline: float | None = None,
    ) -> LayoutParams:
        """Вычисляет вертикальные границы всех элементов.

        Компоновка снизу вверх:

        1. Отметки Брэгга (самый низ).
        2. Разностная кривая diff, отрисованная вдоль y = 0 —
           занимает диапазон [diff_min, diff_max].
        3. Зазор ``gap`` между верхом diff и низом obs/calc.
        4. Профили obs/calc, сдвинутые вверх на ``data_baseline``.
        """
        diff = self.i_diff
        diff_min = float(np.min(diff)) if show_diff else 0.0
        diff_max = float(np.max(diff)) if show_diff else 0.0

        obs_calc_min = float(np.min(np.minimum(self.i_obs, self.i_calc)))
        if force_baseline is not None:
            data_baseline = force_baseline
        elif show_diff:
            # Полоса рисуется симметрично вокруг нуля, поэтому в зазор обязана войти не
            # только наблюдаемая невязка, но и её верхняя граница: при хорошей подгонке
            # (diff_max заметно меньше 3σ) иначе полоса заходит в зону данных.
            effective_diff_max = diff_max
            if self.show_sigma_band and self._yscale is None:
                effective_diff_max = max(
                    effective_diff_max,
                    self.sigma_band_multiplier * float(np.max(self.sigma)),
                )
            data_baseline = effective_diff_max + self.gap - obs_calc_min
        else:
            data_baseline = 0.0

        obs_calc_max = float(np.max(np.maximum(self.i_obs, self.i_calc)))
        top = obs_calc_max + data_baseline

        # нижняя граница: diff или просто obs_calc_min + data_baseline
        if show_diff:
            bottom = diff_min
            if self.show_sigma_band and self._yscale is None:
                bottom = min(
                    bottom,
                    -self.sigma_band_multiplier * float(np.max(self.sigma)),
                )
        else:
            bottom = obs_calc_min + data_baseline

        # отметки Брэгга располагаются ниже текущего дна
        bragg_top = 0.0
        if show_bragg and self.diffractogram.phases:
            bragg_top = bottom - self.gap
            n = len(self.diffractogram.phases)
            bottom = bragg_top - n * self.tick_height - (n - 1) * self.tick_row_gap

        return LayoutParams(
            max_height=top,
            depth_below=bottom,
            data_baseline=data_baseline,
            bragg_top_start=bragg_top,
        )

    def draw_xrd(
        self,
        color_obs: str = "red",
        color_calc: str = "black",
        color_diff: str = "gray",
        show_diff: bool = False,
        show_bragg: bool = False,
        marker_size: float = 3.0,
        calc_linewidth: float = 1.5,
        force_baseline: float | None = None,
    ) -> None:
        layout = self.calculate_layout(show_diff=show_diff, show_bragg=show_bragg, force_baseline=force_baseline)
        b = layout.data_baseline

        # diff вдоль y = 0
        if show_diff:
            self.ax.plot(
                self.diffractogram.x,
                self.i_diff,
                color=color_diff,
                linewidth=0.6,
                alpha=0.7,
                zorder=2,
            )
            # полоса ожидаемого разброса счётной статистики; осмысленна только на
            # линейной оси, потому что остаток вокруг нуля нельзя возводить в лог
            if self.show_sigma_band and self._yscale is None:
                band = self.sigma_band_multiplier * self.sigma
                self.ax.fill_between(
                    self.diffractogram.x,
                    -band,
                    band,
                    color=self.sigma_band_color,
                    alpha=self.sigma_band_alpha,
                    linewidth=0,
                    zorder=1,
                )

        # obs и calc подняты на data_baseline
        self.ax.scatter(
            self.diffractogram.x,
            self.i_obs + b,
            s=marker_size,
            color=color_obs,
            edgecolors="none",
            zorder=3,
            label="_nolegend_",
        )
        self.ax.plot(
            self.diffractogram.x,
            self.i_calc + b,
            color=color_calc,
            linewidth=calc_linewidth,
            zorder=4,
            label="_nolegend_",
        )

        # отметки Брэгга
        if show_bragg and self.diffractogram.phases:
            top = layout.bragg_top_start
            step = self.tick_height + self.tick_row_gap
            for phase in self.diffractogram.phases:
                if phase.color is not None:
                    self.ax.vlines(
                        x=phase.angles,
                        ymin=top - self.tick_height,
                        ymax=top,
                        colors=phase.color,
                        linewidth=1.0,
                        zorder=2,
                    )
                top -= step

    def autoscale_y(self, show_diff: bool = False, show_bragg: bool = False) -> None:
        layout = self.calculate_layout(show_diff=show_diff, show_bragg=show_bragg)
        span = layout.max_height - layout.depth_below
        margin = span * 0.05

        y_top = layout.max_height + (
            self.diffractogram.ymax_offset if self.diffractogram.ymax_offset is not None else margin
        )

        self.ax.set_ylim(
            bottom=layout.depth_below - margin,
            top=y_top,
        )

    def draw_labels(self, title: str | None = None, show_rwp: bool = True) -> None:
        lines: list[str] = []
        if title:
            lines.append(title)
        elif self.diffractogram.title:
            lines.append(self.diffractogram.title)

        if (
            show_rwp
            and self.diffractogram.stats
            and self.diffractogram.stats.Rwp
            and self.diffractogram.stats.Rwp.value > 0
        ):
            lines.append(f"$R_{{wp}}={self.diffractogram.stats.Rwp.to_sig_figs(2)}\\%$")
        if lines:
            self.ax.text(
                0.02,
                0.95,
                "\n".join(lines),
                transform=self.ax.transAxes,
                va="top",
                ha="left",
                bbox={"facecolor": "white", "alpha": 0.85, "edgecolor": "none", "pad": 1.0},
                zorder=10,
            )

    def draw_phase_legend(
        self,
        loc: LegendLoc = "upper right",
        show_rwp: bool = False,
        transparent: bool = True,
        legend_alignment: str = "left",
        **kwargs,
    ) -> None:
        handles: list[Line2D] = []
        single_phase = len(self.diffractogram.phases) == 1
        for phase in self.diffractogram.phases:
            label = phase.pretty_name or phase.phase_id
            if self.show_weight and phase.params and phase.params.Weight_Percentage is not None:
                w_str = "100" if single_phase else phase.params.Weight_Percentage.to_compact()
                label = rf"{label} $-$ {w_str}%"
            if self.show_rb and phase.params and phase.params.RBragg is not None:
                label = rf"{label} ($R_B={phase.params.RBragg.to_sig_figs(2)}\%$)"
            handles.append(Line2D([0], [0], color=phase.color, linewidth=0, label=label))

        if (
            show_rwp
            and self.diffractogram.stats
            and self.diffractogram.stats.Rwp
            and self.diffractogram.stats.Rwp.value > 0
        ):
            handles.append(
                Line2D([0], [0], color="none", label=f"$R_{{wp}}={self.diffractogram.stats.Rwp.to_sig_figs(2)}\\%$")
            )

        if not handles:
            return

        bbox_to_anchor = kwargs.pop("bbox_to_anchor", None)
        self._legend_is_outside = False

        parsed_outside = parse_outside_legend_loc(loc)
        if parsed_outside is not None:
            bbox, real_loc = parsed_outside
            if bbox_to_anchor is None:
                bbox_to_anchor = bbox
            loc = cast("LegendLoc", real_loc)
            self._legend_is_outside = True
            if "borderaxespad" not in kwargs:
                kwargs["borderaxespad"] = 0.0

        legend = self.ax.legend(
            handles=handles,
            loc=loc,
            bbox_to_anchor=bbox_to_anchor,
            frameon=True,
            framealpha=0.0 if transparent else 0.8,
            edgecolor="none",
            handlelength=0,
            handletextpad=0,
            alignment=legend_alignment,
            **kwargs,
        )
        n = len(self.diffractogram.phases)
        for text, handle in zip(legend.get_texts()[:n], handles[:n], strict=True):
            text.set_color(handle.get_color())

    def make_room_for_legend(self, gap_frac: float = 0.05, renderer: Any = None) -> None:
        if getattr(self, "_legend_is_outside", False):
            return
        legend = self.ax.get_legend()
        if legend is None:
            return
        if renderer is None:
            fig = self.ax.get_figure()
            if fig is None:
                return
            fig.canvas.draw()
            renderer = fig.canvas.get_renderer()  # type: ignore[union-attr, attr-defined]

        bbox = legend.get_window_extent(renderer)
        ax_bbox = self.ax.get_window_extent(renderer)
        if ax_bbox.height <= 0:
            return
        legend_h_frac = bbox.height / ax_bbox.height

        data_frac = 1.0 - legend_h_frac - gap_frac
        if data_frac <= 0:
            return

        limits = self.ax.get_ylim()
        y_min, y_max = limits
        new_top = y_min + (y_max - y_min) / data_frac
        self.ax.set_ylim(top=new_top)

    def draw_inset(self, settings: Settings) -> None:
        """Отрисовывает увеличенный фрагмент (врезку) во внутренних осях, если он настроен."""
        inset_config = self.diffractogram.inset
        if inset_config is None:
            return

        # 1. Получаем сдвиг baseline основного графика
        layout_main = self.calculate_layout(show_diff=settings.show_diff, show_bragg=settings.show_bragg)
        b_main = layout_main.data_baseline

        # Создаем оси врезки
        ax_inset = self.ax.inset_axes(inset_config.bounds)

        # Рисуем XRD на врезке, повторно используя класс Plot
        inset_plotter = Plot(
            ax=ax_inset,
            diffractogram=self.diffractogram,
            normalize=settings.normalize,
            subtract_background=settings.subtract_bkg,
            yscale=settings.yscale,
            show_weight=settings.show_weight,
            show_rb=settings.show_rb,
            gap_by_last_degrees=settings.gap_by_last_degrees,
            show_sigma_band=settings.show_sigma_band,
            sigma_band_multiplier=settings.sigma_band_multiplier,
            sigma_band_color=settings.sigma_band_color,
            sigma_band_alpha=settings.sigma_band_alpha,
        )

        # Рисуем данные на врезке со сдвигом основного графика
        inset_plotter.draw_xrd(
            color_obs=settings.color_obs,
            color_calc=settings.color_calc,
            color_diff=settings.color_diff,
            show_diff=inset_config.show_diff,
            show_bragg=inset_config.show_bragg,
            marker_size=settings.marker_size,
            calc_linewidth=settings.calc_linewidth,
            force_baseline=b_main,
        )

        # Настраиваем пределы осей по X
        x_min, x_max = inset_config.xlim
        ax_inset.set_xlim(x_min, x_max)

        # Автоматически настраиваем пределы по Y на основе данных в диапазоне x_min <= x <= x_max
        x_data = self.diffractogram.x
        mask = (x_data >= x_min) & (x_data <= x_max)

        if np.any(mask):
            layout_inset = inset_plotter.calculate_layout(
                show_diff=inset_config.show_diff,
                show_bragg=inset_config.show_bragg,
                force_baseline=b_main,
            )
            b = layout_inset.data_baseline

            obs_vals = inset_plotter.i_obs[mask] + b
            calc_vals = inset_plotter.i_calc[mask] + b
            all_vals = np.concatenate([obs_vals, calc_vals])

            if inset_config.show_diff:
                diff_vals = inset_plotter.i_diff[mask]
                all_vals = np.concatenate([all_vals, diff_vals])

            ymin = float(np.min(all_vals))
            ymax = float(np.max(all_vals))
            span = ymax - ymin
            if span == 0:
                span = 1.0
            margin = span * 0.05

            # Применяем пользовательский ymax_offset, если он задан
            y_top = ymax + (inset_config.ymax_offset if inset_config.ymax_offset is not None else margin)

            y_bottom = ymin
            if inset_config.show_bragg and self.diffractogram.phases:
                n = len(self.diffractogram.phases)
                bragg_top = ymin - inset_plotter.gap
                y_bottom = bragg_top - n * inset_plotter.tick_height - (n - 1) * inset_plotter.tick_row_gap

            ax_inset.set_ylim(bottom=y_bottom - margin, top=y_top)
        else:
            inset_plotter.autoscale_y(show_diff=inset_config.show_diff, show_bragg=inset_config.show_bragg)

        # Оформление тиков врезки
        ax_inset.tick_params(
            axis="y",
            which="both",
            direction="in",
            right=True,
            left=inset_config.show_yticks,
            labelleft=inset_config.show_yticklabels,
        )
        ax_inset.tick_params(
            axis="x",
            which="both",
            direction="in",
            top=True,
            bottom=inset_config.show_xticks,
            labelbottom=inset_config.show_xticklabels,
        )
        ax_inset.ticklabel_format(axis="y", style="plain")

        # Рисуем линии-индикаторы
        self.ax.indicate_inset_zoom(ax_inset, edgecolor="black", alpha=0.3)
