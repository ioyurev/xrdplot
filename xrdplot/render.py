"""
Сборка многопанельной фигуры из списка конфигов.

Типичный сценарий::

    from xrdplot import build_figure, DiffractogramConfig, PlotSettings
    import matplotlib.pyplot as plt

    fig = build_figure(
        diffractograms=[
            DiffractogramConfig("sample_1.txt"),
            DiffractogramConfig("sample_2.txt", title="После отжига"),
        ],
        settings=PlotSettings(lang="ru", xlim=(10, 80), ncols=2),
    )
    plt.savefig("figure.pdf")
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

import matplotlib.gridspec as gridspec
import matplotlib.pyplot as plt

if TYPE_CHECKING:
    from matplotlib.axes import Axes
    from matplotlib.figure import Figure

    from .models import XRDData

from .localization import get_labels
from .parser import parse_xrd_file
from .plot import Plot


@dataclass(frozen=True)
class DiffractogramConfig:
    file: str | Path
    phase_labels: dict[str, str] | None = None
    title: str | None = None


@dataclass(frozen=True)
class PlotSettings:
    subtract_bkg: bool = False
    normalize: bool = False
    show_bragg: bool = True
    show_diff: bool = True
    show_rb: bool = False
    show_rwp: str | bool = "legend"   # 'legend' | 'text' | False
    legend_no_overlap: bool = True
    legend_transparent: bool = True
    lang: str = "en"
    xlim: tuple[float, float] = (15.0, 60.0)
    ncols: int = 2
    panel_size: tuple[float, float] = (3.5, 3.5)
    figsize: tuple[float, float] | None = None
    dpi: int = 300
    yscale_1000: bool = False
    marker_size: float = 4.0
    calc_linewidth: float = 1.0
    legend_loc: str = "best"
    show_panel_labels: bool = True


# ── вспомогательные ───────────────────────────────────────────────────────────

def _make_axes(fig: Figure, n: int, ncols: int) -> list[Axes]:
    """Сетка осей; последняя неполная строка — центрируется."""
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
    """Выводит параметры рефайнмента в терминал."""
    print(f"--- {Path(cfg.file).name} ---")
    if data.stats:
        s = data.stats
        print("Stats:")
        for name, v in (("Rexp", s.Rexp), ("Rp", s.Rp), ("Rwp", s.Rwp), ("GOF", s.GOF)):
            print(f"  {name} = {v.value:.1f}" if v else f"  {name} = —")
    if data.phase_params:
        print("Phases:")
        for pid, p in data.phase_params.items():
            label = (cfg.phase_labels or {}).get(pid, pid)
            plain = (
                label.replace("$", "").replace("_", "")
                     .replace("^", "").replace("{", "").replace("}", "")
            )
            suffix = f" - {p.Weight_Percentage.to_compact()}%" if p.Weight_Percentage else ""
            print(f"  {plain}{suffix}:")
            for item in [
                f"RB = {p.RBragg.value:.1f}%" if p.RBragg else None,
                f"SpaceGroup = {p.SpaceGroup}" if p.SpaceGroup else None,
                f"a = {p.a}" if p.a else None,
                f"b = {p.b}" if p.b else None,
                f"c = {p.c}" if p.c else None,
                f"V = {p.Volume.value:.2f}" if p.Volume else None,
            ]:
                if item:
                    print(f"    {item}")
    print("-" * 40)


# ── публичная функция ─────────────────────────────────────────────────────────

def build_figure(
    diffractograms: list[DiffractogramConfig],
    settings: PlotSettings,
) -> Figure:
    L = get_labels(settings.lang)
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

    color_registry: dict[str, tuple] = {}
    last_row_start = (nrows - 1) * ncols
    incomplete = n > 1 and n % ncols != 0
    penultimate_start = last_row_start - ncols

    for i, (ax, cfg) in enumerate(zip(axes, diffractograms)):
        data = parse_xrd_file(
            Path(cfg.file),
            assignment_labels=cfg.phase_labels,
            color_registry=color_registry,
        )
        _print_info(cfg, data)

        plotter = Plot(
            ax=ax,
            xrd_data=data,
            normalize=settings.normalize,
            subtract_background=settings.subtract_bkg,
            yscale=0.001 if settings.yscale_1000 else 1.0,
            show_rb=settings.show_rb,
        )
        plotter.draw_xrd(
            show_diff=settings.show_diff,
            show_bragg=settings.show_bragg,
            marker_size=settings.marker_size,
            calc_linewidth=settings.calc_linewidth,
        )
        plotter.autoscale_y(show_diff=settings.show_diff, show_bragg=settings.show_bragg)

        if settings.show_rwp == "text":
            plotter.draw_labels()

        if settings.show_bragg:
            plotter.draw_phase_legend(
                loc=settings.legend_loc,
                show_rwp=(settings.show_rwp == "legend"),
                transparent=settings.legend_transparent,
            )
            if settings.legend_no_overlap:
                plotter.make_room_for_legend()

        ax.tick_params(axis="both", which="both", direction="in", top=True, right=True)
        ax.set_xlim(*settings.xlim)
        ax.ticklabel_format(axis="y", style="plain")

        if settings.show_panel_labels:
            ax.text(
                0.02, 0.98, f"({L['panel_letters'][i]})",
                transform=ax.transAxes, va="top", ha="left", fontsize=16,
            )

        if cfg.title is not None:
            ax.set_title(cfg.title, loc="left", fontsize=8, pad=3)

        in_last = i >= last_row_start
        in_penult = incomplete and penultimate_start <= i < last_row_start
        if not in_last and not in_penult:
            ax.tick_params(labelbottom=False)

    # ── подписи осей ──────────────────────────────────────────────────────────
    if settings.normalize:
        ylabel = L["ylabel_norm"]
    elif settings.yscale_1000:
        ylabel = L["ylabel_au_k"]
    else:
        ylabel = L["ylabel_au"]

    syl = fig.supylabel(ylabel)
    fig.supxlabel(L["xlabel"])
    plt.tight_layout()

    # Позиционирование supylabel при одиночной панели в последней строке
    if incomplete and n % ncols == 1 and nrows >= 2:
        fig.canvas.draw()
        main_axes = axes[:last_row_start]
        y_top = max(a.get_position().y1 for a in main_axes)
        y_bot = min(a.get_position().y0 for a in main_axes)
        x, _ = syl.get_position()
        syl.set_position((x, (y_top + y_bot) / 2))

    return fig
