"""
Класс :class:`Plot` — вся matplotlib-логика одного диффрактограмма.
"""
from __future__ import annotations

from typing import Callable, NamedTuple

import numpy as np
from matplotlib.axes import Axes
from matplotlib.lines import Line2D

from .models import XRDData


class LayoutParams(NamedTuple):
    """Геометрические параметры вертикальной раскладки панели.

    Attributes:
        max_height:           Максимум данных.
        depth_below:          Минимум с учётом diff и Брэгга.
        diff_baseline_offset: Вертикальный сдвиг разностной кривой.
        bragg_top_start:      Y верха первой строки отметок Брэгга.
    """

    max_height: float
    depth_below: float
    diff_baseline_offset: float
    bragg_top_start: float


class Plot:
    """Обёртка над ``Axes`` для рисования диффрактограмма Ритвельда.

    Args:
        ax:                  Оси matplotlib.
        xrd_data:            Данные диффрактограмма.
        normalize:           Нормировать на максимум наблюдаемого профиля.
        subtract_background: Вычитать фон.
        yscale:              Функция преобразования оси Y, применяется к
                             obs и calc после нормировки/вычитания.
                             Например: ``lambda y: y / 1000``,
                             ``np.sqrt``, ``np.log10``.
                             ``None`` — без преобразования.
        show_rb:             Добавлять R_B в легенду фаз.
    """

    def __init__(
        self,
        ax: Axes,
        xrd_data: XRDData,
        normalize: bool = False,
        subtract_background: bool = False,
        yscale: Callable[[np.ndarray], np.ndarray] | None = None,
        show_rb: bool = False,
    ) -> None:
        self.ax = ax
        self.xrd_data = xrd_data
        self.show_rb = show_rb

        obs = xrd_data.i_obs.copy().astype(float)
        calc = xrd_data.i_calc.copy().astype(float)
        bkg = xrd_data.i_bkg.copy().astype(float)

        if subtract_background:
            obs -= bkg
            calc -= bkg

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

        span = float(np.max(obs) - np.min(obs))
        self.gap = 0.05 * span
        self.tick_height = 0.04 * span
        self.tick_row_gap = 0.2 * self.tick_height

    # ── геометрия ────────────────────────────────────────────────────────

    def calculate_layout(
        self,
        show_diff: bool = False,
        show_bragg: bool = False,
    ) -> LayoutParams:
        """Вычисляет вертикальные границы всех элементов.

        Args:
            show_diff:  Учитывать место под разностную кривую.
            show_bragg: Учитывать место под отметки Брэгга.

        Returns:
            :class:`LayoutParams` с границами для автомасштаба.
        """
        main_min = float(np.min(np.minimum(self.i_obs, self.i_calc)))
        main_max = float(np.max(np.maximum(self.i_obs, self.i_calc)))
        bottom = main_min

        diff_offset = 0.0
        if show_diff:
            diff = self.i_obs - self.i_calc
            diff_offset = main_min - self.gap - float(np.max(diff))
            bottom = diff_offset + float(np.min(diff))

        bragg_top = 0.0
        if show_bragg and self.xrd_data.bragg_series:
            bragg_top = bottom - self.gap
            n = len(self.xrd_data.bragg_series)
            bottom = bragg_top - n * self.tick_height - (n - 1) * self.tick_row_gap

        return LayoutParams(main_max, bottom, diff_offset, bragg_top)

    # ── рисование ────────────────────────────────────────────────────────

    def draw_xrd(
        self,
        color_obs: str = 'red',
        color_calc: str = 'black',
        color_diff: str = 'gray',
        show_diff: bool = False,
        show_bragg: bool = False,
        marker_size: float = 4.0,
        calc_linewidth: float = 0.8,
    ) -> None:
        """Рисует профили, разностную кривую и отметки Брэгга.

        Args:
            color_obs:      Цвет точек наблюдаемого профиля.
            color_calc:     Цвет линии рассчитанного профиля.
            color_diff:     Цвет разностной кривой.
            show_diff:      Рисовать разностную кривую.
            show_bragg:     Рисовать отметки рефлексов.
            marker_size:    Размер маркеров scatter (пункты²).
            calc_linewidth: Толщина линии рассчитанного профиля.
        """
        layout = self.calculate_layout(show_diff=show_diff, show_bragg=show_bragg)

        self.ax.scatter(
            self.xrd_data.x, self.i_obs,
            s=marker_size, color=color_obs,
            edgecolors='none', zorder=3, label='_nolegend_',
        )
        self.ax.plot(
            self.xrd_data.x, self.i_calc,
            color=color_calc, linewidth=calc_linewidth,
            zorder=4, label='_nolegend_',
        )

        if show_diff:
            diff = self.i_obs - self.i_calc
            self.ax.plot(
                self.xrd_data.x, diff + layout.diff_baseline_offset,
                color=color_diff, linewidth=0.6, alpha=0.7, zorder=2,
            )

        if show_bragg and self.xrd_data.bragg_series:
            top = layout.bragg_top_start
            step = self.tick_height + self.tick_row_gap
            for series in self.xrd_data.bragg_series:
                self.ax.vlines(
                    x=series.angles,
                    ymin=top - self.tick_height,
                    ymax=top,
                    colors=series.color,
                    linewidth=1.0,
                    zorder=2,
                )
                top -= step

    def autoscale_y(self, show_diff: bool = False, show_bragg: bool = False) -> None:
        """Устанавливает ``ylim`` с 5%-м отступом.

        Args:
            show_diff:  Учитывать место под разностную кривую.
            show_bragg: Учитывать место под отметки Брэгга.
        """
        layout = self.calculate_layout(show_diff=show_diff, show_bragg=show_bragg)
        span = layout.max_height - layout.depth_below
        margin = span * 0.05
        self.ax.set_ylim(
            bottom=layout.depth_below - margin,
            top=layout.max_height + margin,
        )

    def draw_labels(self, title: str | None = None, show_rwp: bool = True) -> None:
        """Текстовая вставка с заголовком и/или R_wp.

        Args:
            title:    Текст заголовка. ``None`` → не добавлять.
            show_rwp: Добавить строку с R_wp.
        """
        lines: list[str] = []
        if title:
            lines.append(title)
        if show_rwp and self.xrd_data.stats and self.xrd_data.stats.Rwp:
            rwp = self.xrd_data.stats.Rwp.value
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
        **kwargs,
    ) -> None:
        """Цветная легенда фаз.

        Цвет текста каждой строки совпадает с цветом маркеров Брэгга.

        Args:
            loc:         Позиция легенды.
            show_rwp:    Добавить строку R_wp в конец.
            transparent: Прозрачный фон легенды.
            **kwargs:    Передаются в ``Axes.legend()``.
        """
        handles: list[Line2D] = []
        for series in self.xrd_data.bragg_series:
            label = series.assignment
            if self.show_rb and self.xrd_data.phase_params:
                p = self.xrd_data.phase_params.get(series.phase_id)
                if p and p.RBragg is not None:
                    label = rf'{label} ($R_B={p.RBragg.value:.2f}\%$)'
            handles.append(
                Line2D([0], [0], color=series.color, linewidth=0, label=label)
            )

        if show_rwp and self.xrd_data.stats and self.xrd_data.stats.Rwp:
            rwp = self.xrd_data.stats.Rwp.value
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
            **kwargs,
        )
        n = len(self.xrd_data.bragg_series)
        for text, handle in zip(legend.get_texts()[:n], handles[:n]):
            text.set_color(handle.get_color())

    def make_room_for_legend(self, gap: float = 0.01) -> None:
        """Расширяет ``ylim`` вниз, чтобы легенда не перекрывала данные.

        Args:
            gap: Минимальный зазор под легендой в единицах осей.
        """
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
