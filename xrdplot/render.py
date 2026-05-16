"""
Сборка многопанельной фигуры.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, TYPE_CHECKING

import matplotlib.gridspec as gridspec
import matplotlib.pyplot as plt
import numpy as np

if TYPE_CHECKING:
    from matplotlib.axes import Axes
    from matplotlib.figure import Figure

from .models import XRDData
from .parser import parse_xrd_file
from .plot import Plot
from .styles import AxisLabels, PhaseStyle, ProfileColors

# Готовые наборы подписей для удобства импорта
LABELS_EN = AxisLabels(
    xlabel=r'2$\theta$, degrees',
    ylabel='$I$, cts',
    panel_letters='abcdefghijklmnopqrstuvwxyz',
)

LABELS_RU = AxisLabels(
    xlabel=r'2$\theta$, град.',
    ylabel='$I$, имп',
    panel_letters='абвгдежзиклмнопрстуфхцчшщэюя',
)


@dataclass
class DiffractogramConfig:
    """Конфигурация одного диффрактограмма на фигуре.

    Attributes:
        file:         Путь к файлу экспорта.
        pretty_names: Словарь ``{phase_id: PhaseStyle}`` — переопределение
                      имени и/или цвета фаз. Ключи — идентификаторы фаз
                      из секции ``[PEAKS]`` файла экспорта.
        title:        Подпись панели. ``None`` → без подписи.

    Examples:
        ::

            DiffractogramConfig(
                file='sample.txt',
                pretty_names={
                    'Gd2O3': PhaseStyle(
                        label=r'Gd$_2$O$_3$: Yb, Er',
                        color='steelblue',
                    ),
                },
                title='После отжига',
            )
    """

    file: str | Path
    pretty_names: dict[str, PhaseStyle] | None = None
    title: str | None = None


@dataclass
class PlotSettings:
    """Глобальные настройки внешнего вида фигуры.

    Attributes:
        subtract_bkg:      Вычитать фон.
        normalize:         Нормировать на максимум.
        show_bragg:        Отображать отметки Брэгга.
        show_diff:         Отображать разностную кривую.
        show_rb:           Добавлять R_B в легенду.
        show_rwp:          ``'legend'``, ``'text'`` или ``False``.
        legend_no_overlap: Расширять ylim под легенду.
        legend_transparent: Прозрачный фон легенды.
        labels:            Подписи осей и буквы панелей.
                           Используйте ``LABELS_EN`` или ``LABELS_RU``
                           или создайте свой :class:`~xrdplot.styles.AxisLabels`.
        colors:            Цвета obs/calc/diff.
        xlim:              Диапазон 2θ, градусы.
        ncols:             Число колонок (при n > 1).
        panel_size:        Размер панели (ш × в), дюймы.
        figsize:           Явный размер фигуры; перекрывает ``panel_size``.
        dpi:               Разрешение.
        yscale:            Функция преобразования оси Y.
                           Применяется к массивам obs и calc после
                           нормировки/вычитания фона.
                           Примеры::

                               yscale=lambda y: y / 1000
                               yscale=np.sqrt
                               yscale=np.log10

                           ``None`` — без преобразования.
        marker_size:       Размер маркеров (пункты²).
        calc_linewidth:    Толщина линии calc.
        legend_loc:        Позиция легенды.
        show_panel_labels: Буквенные метки панелей.
    """

    subtract_bkg: bool = False
    normalize: bool = False
    show_bragg: bool = True
    show_diff: bool = True
    show_rb: bool = False
    show_rwp: str | bool = 'legend'
    legend_no_overlap: bool = True
    legend_transparent: bool = True
    labels: AxisLabels = field(default_factory=lambda: LABELS_EN)
    colors: ProfileColors = field(default_factory=ProfileColors)
    xlim: tuple[float, float] = (15.0, 60.0)
    ncols: int = 2
    panel_size: tuple[float, float] = (3.5, 3.5)
    figsize: tuple[float, float] | None = None
    dpi: int = 300
    yscale: Callable[[np.ndarray], np.ndarray] | None = None
    marker_size: float = 4.0
    calc_linewidth: float = 1.0
    legend_loc: str = 'best'
    show_panel_labels: bool = True


# ── вспомогательные ───────────────────────────────────────────────────────────

def _make_axes(fig: Figure, n: int, ncols: int) -> list[Axes]:
    nrows = math.ceil(n / ncols)
    last_k = n % ncols or ncols
    gs = gridspec.GridSpec(nrows, ncols * 2, figure=fig)
    axes: list[Axes] = []
    for idx in range(n):
        row, col = divmod(idx, ncols)
        if row < nrows - 1 or last_k == ncols:
            ax = fig.add_subplot(gs[row, col * 2: col * 2 + 2])
        else:
            offset = ncols - last_k
            c = idx - (nrows - 1) * ncols
            start = offset + c * 2
            ax = fig.add_subplot(gs[row, start: start + 2])
        axes.append(ax)
    for ax in axes[1:]:
        ax.sharex(axes[0])
    return axes


def _print_info(cfg: DiffractogramConfig, data: XRDData) -> None:
    print(f'--- {Path(cfg.file).name} ---')
    if data.stats:
        s = data.stats
        print('Stats:')
        for nm, v in (('Rexp', s.Rexp), ('Rp', s.Rp), ('Rwp', s.Rwp), ('GOF', s.GOF)):
            print(f'  {nm} = {v.value:.1f}' if v else f'  {nm} = —')
    if data.phase_params:
        print('Phases:')
        for pid, p in data.phase_params.items():
            style = (cfg.pretty_names or {}).get(pid, PhaseStyle())
            raw_label = style.label if style.label is not None else pid
            plain = (
                raw_label.replace('$', '').replace('_', '')
                         .replace('^', '').replace('{', '').replace('}', '')
            )
            suffix = f' - {p.Weight_Percentage.to_compact()}%' if p.Weight_Percentage else ''
            print(f'  {plain}{suffix}:')
            for item in [
                f'RB = {p.RBragg.value:.1f}%' if p.RBragg else None,
                f'SpaceGroup = {p.SpaceGroup}' if p.SpaceGroup else None,
                f'a = {p.a}' if p.a else None,
                f'b = {p.b}' if p.b else None,
                f'c = {p.c}' if p.c else None,
                f'V = {p.Volume.value:.2f}' if p.Volume else None,
            ]:
                if item:
                    print(f'    {item}')
    print('-' * 40)


# ── публичная функция ─────────────────────────────────────────────────────────

def build_figure(
    diffractograms: list[DiffractogramConfig],
    settings: PlotSettings,
) -> Figure:
    """Создаёт многопанельную фигуру matplotlib.

    Args:
        diffractograms: Список конфигов; порядок = порядок панелей.
        settings:       Глобальные настройки оформления.

    Returns:
        Готовый :class:`~matplotlib.figure.Figure`.
    """
    L = settings.labels
    n = len(diffractograms)
    ncols = 1 if n == 1 else settings.ncols
    nrows = math.ceil(n / ncols)
    pw, ph = settings.panel_size
    figsize = settings.figsize or (pw * ncols, ph * nrows)

    if n == 1:
        fig, ax0 = plt.subplots(1, 1, figsize=figsize, dpi=settings.dpi)
        axes: list[Axes] = [ax0]
    else:
        fig = plt.figure(figsize=figsize, dpi=settings.dpi)
        axes = _make_axes(fig=fig, n=n, ncols=ncols)

    color_registry: dict[str, tuple | str] = {}
    last_row_start = (nrows - 1) * ncols
    incomplete = n > 1 and n % ncols != 0
    penultimate_start = last_row_start - ncols

    for i, (ax, cfg) in enumerate(zip(axes, diffractograms)):
        data = parse_xrd_file(
            Path(cfg.file),
            pretty_names=cfg.pretty_names,
            color_registry=color_registry,
        )
        _print_info(cfg, data)

        plotter = Plot(
            ax=ax,
            xrd_data=data,
            normalize=settings.normalize,
            subtract_background=settings.subtract_bkg,
            yscale=settings.yscale,
            show_rb=settings.show_rb,
        )
        plotter.draw_xrd(
            colors=settings.colors,
            show_diff=settings.show_diff,
            show_bragg=settings.show_bragg,
            marker_size=settings.marker_size,
            calc_linewidth=settings.calc_linewidth,
        )
        plotter.autoscale_y(show_diff=settings.show_diff, show_bragg=settings.show_bragg)

        if settings.show_rwp == 'text':
            plotter.draw_labels()

        if settings.show_bragg:
            plotter.draw_phase_legend(
                loc=settings.legend_loc,
                show_rwp=(settings.show_rwp == 'legend'),
                transparent=settings.legend_transparent,
            )
            if settings.legend_no_overlap:
                plotter.make_room_for_legend()

        ax.tick_params(axis='both', which='both', direction='in', top=True, right=True)
        ax.set_xlim(*settings.xlim)
        ax.ticklabel_format(axis='y', style='plain')

        if settings.show_panel_labels:
            ax.text(
                0.02, 0.98, f'({L.panel_letters[i]})',
                transform=ax.transAxes, va='top', ha='left', fontsize=16,
            )

        if cfg.title is not None:
            ax.set_title(cfg.title, loc='left', fontsize=8, pad=3)

        in_last = i >= last_row_start
        in_penult = incomplete and penultimate_start <= i < last_row_start
        if not in_last and not in_penult:
            ax.tick_params(labelbottom=False)

    syl = fig.supylabel(L.ylabel)
    fig.supxlabel(L.xlabel)
    plt.tight_layout()

    if incomplete and n % ncols == 1 and nrows >= 2:
        fig.canvas.draw()
        main_axes = axes[:last_row_start]
        y_top = max(a.get_position().y1 for a in main_axes)
        y_bot = min(a.get_position().y0 for a in main_axes)
        x, _ = syl.get_position()
        syl.set_position((x, (y_top + y_bot) / 2))

    return fig
