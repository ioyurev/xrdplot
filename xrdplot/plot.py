"""
Класс Plot — вся matplotlib-логика одного диффрактограмма.
"""
from __future__ import annotations

import logging
from typing import Callable, NamedTuple

import numpy as np
from matplotlib.axes import Axes
from matplotlib.lines import Line2D

from xrdplot.models import Diffractogram

logger = logging.getLogger(__name__)


class LayoutParams(NamedTuple):
    max_height: float
    depth_below: float
    data_baseline: float   # вертикальный сдвиг obs+calc над diff
    bragg_top_start: float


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
    ) -> None:
        self.ax = ax
        self.diffractogram = diffractogram
        self.show_weight = show_weight
        self.show_rb = show_rb

        obs = diffractogram.i_obs.copy().astype(float)
        calc = diffractogram.i_calc.copy().astype(float)
        if diffractogram.i_bkg is not None:
            bkg = diffractogram.i_bkg.copy().astype(float)
        else:
            bkg = np.zeros_like(obs)

        if subtract_background:
            if diffractogram.i_bkg is not None:
                obs -= bkg
                calc -= bkg
            else:
                logger.warning(
                    "subtract_background is True, but no background data (i_bkg is None). "
                    "Skipping subtraction."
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
            data_baseline = diff_max + self.gap - obs_calc_min
        else:
            data_baseline = 0.0

        obs_calc_max = float(np.max(np.maximum(self.i_obs, self.i_calc)))
        top = obs_calc_max + data_baseline

        # нижняя граница: diff или просто obs_calc_min + data_baseline
        if show_diff:
            bottom = diff_min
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
        color_obs: str = 'red',
        color_calc: str = 'black',
        color_diff: str = 'gray',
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
                self.diffractogram.x, self.i_diff,
                color=color_diff, linewidth=0.6, alpha=0.7, zorder=2,
            )

        # obs и calc подняты на data_baseline
        self.ax.scatter(
            self.diffractogram.x, self.i_obs + b,
            s=marker_size, color=color_obs,
            edgecolors='none', zorder=3, label='_nolegend_',
        )
        self.ax.plot(
            self.diffractogram.x, self.i_calc + b,
            color=color_calc, linewidth=calc_linewidth,
            zorder=4, label='_nolegend_',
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
        
        y_top = layout.max_height + (self.diffractogram.ymax_offset if self.diffractogram.ymax_offset is not None else margin)
        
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

        if show_rwp and self.diffractogram.stats and self.diffractogram.stats.Rwp:
            rwp = self.diffractogram.stats.Rwp.value
            if rwp > 0:
                lines.append(f'$R_{{wp}}={rwp:.2f}\\%$')
        if lines:
            self.ax.text(
                0.02, 0.95, '\n'.join(lines),
                transform=self.ax.transAxes,
                va='top', ha='left',
                bbox=dict(facecolor='white', alpha=0.85, edgecolor='none', pad=1.0),
                zorder=10,
            )

    def draw_phase_legend(
        self,
        loc: str = 'upper right',
        show_rwp: bool = False,
        transparent: bool = True,
        legend_alignment: str = 'left',
        **kwargs,
    ) -> None:
        handles: list[Line2D] = []
        for phase in self.diffractogram.phases:
            label = phase.pretty_name or phase.phase_id
            if self.show_weight and phase.params and phase.params.Weight_Percentage is not None:
                label = rf'{label} $-$ {phase.params.Weight_Percentage.to_compact()}%'
            if self.show_rb and phase.params and phase.params.RBragg is not None:
                label = rf'{label} ($R_B={phase.params.RBragg.value:.2f}\%$)'
            handles.append(
                Line2D([0], [0], color=phase.color, linewidth=0, label=label)
            )

        if show_rwp and self.diffractogram.stats and self.diffractogram.stats.Rwp:
            rwp = self.diffractogram.stats.Rwp.value
            if rwp > 0:
                handles.append(
                    Line2D([0], [0], color='none', label=f'$R_{{wp}}={rwp:.2f}\\%$')
                )

        if not handles:
            return

        legend = self.ax.legend(
            handles=handles,
            loc=loc,
            frameon=True,
            framealpha=0.0 if transparent else 0.8,
            edgecolor='none',
            handlelength=0,
            handletextpad=0,
            alignment=legend_alignment,
            **kwargs,
        )
        n = len(self.diffractogram.phases)
        for text, handle in zip(legend.get_texts()[:n], handles[:n]):
            text.set_color(handle.get_color())

    def make_room_for_legend(self, gap: float = 0.01) -> None:
        legend = self.ax.get_legend()
        if legend is None:
            return
        fig = self.ax.get_figure()
        if fig is None:
            return
        fig.canvas.draw()
        bbox = legend.get_window_extent(
            fig.canvas.get_renderer()  # type: ignore[union-attr, attr-defined]
        )
        bbox_ax = bbox.transformed(self.ax.transAxes.inverted())
        available = bbox_ax.y0 - gap
        if available <= 0:
            return
        y_min, y_max = self.ax.get_ylim()
        self.ax.set_ylim(top=y_min + (y_max - y_min) / available)

    def draw_inset(self, settings: any) -> None:
        """Отрисовывает увеличенный фрагмент (врезку) во внутренних осях, если он настроен."""
        inset_config = self.diffractogram.inset
        if inset_config is None:
            return

        # 1. Получаем сдвиг baseline основного графика
        layout_main = self.calculate_layout(
            show_diff=settings.show_diff,
            show_bragg=settings.show_bragg
        )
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
            inset_plotter.autoscale_y(
                show_diff=inset_config.show_diff,
                show_bragg=inset_config.show_bragg
            )

        # Оформление тиков врезки
        ax_inset.tick_params(
            axis='y',
            which='both',
            direction='in',
            right=True,
            left=inset_config.show_yticks,
            labelleft=inset_config.show_yticklabels,
        )
        ax_inset.tick_params(
            axis='x',
            which='both',
            direction='in',
            top=True,
            bottom=inset_config.show_xticks,
            labelbottom=inset_config.show_xticklabels,
        )
        ax_inset.ticklabel_format(axis='y', style='plain')

        # Рисуем линии-индикаторы
        self.ax.indicate_inset_zoom(ax_inset, edgecolor='black', alpha=0.3)



