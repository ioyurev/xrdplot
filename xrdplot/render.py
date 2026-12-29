"""
Сборка многопанельной фигуры.
"""

from __future__ import annotations

import logging
import math
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import matplotlib.pyplot as plt
import numpy as np
from matplotlib import gridspec
from matplotlib.axes import Axes
from matplotlib.figure import Figure

from xrdplot.colors import color_for
from xrdplot.models import Diffractogram, Phase
from xrdplot.plot import Plot

logger = logging.getLogger(__name__)


LegendLoc = Literal[
    "best",
    "upper right",
    "upper left",
    "lower left",
    "lower right",
    "right",
    "center left",
    "center right",
    "lower center",
    "upper center",
    "center",
    "outside right upper",
    "outside right center",
    "outside right lower",
    "outside left upper",
    "outside left center",
    "outside left lower",
    "outside upper left",
    "outside upper center",
    "outside upper right",
    "outside lower left",
    "outside lower center",
    "outside lower right",
]


@dataclass
class Settings:
    """Глобальные настройки внешнего вида фигуры.

    Args:
        subtract_bkg:       Вычитать фон перед отображением.
        normalize:          Нормировать профили на максимум.
        show_bragg:         Отображать отметки Брэгга.
        show_diff:          Отображать разностную кривую.
        show_sigma_band:    Заливать полосу ожидаемого разброса счётной статистики
                            (поточечно ±sigma_band_multiplier · σ). Это не
                            доверительный интервал параметров модели и не оценка
                            качества подгонки: полоса показывает, в каких точках
                            остаток перестаёт быть шумом.
        sigma_band_multiplier: Множитель σ для полосы (по умолчанию 3).
        sigma_band_color:   Цвет заливки полосы.
        sigma_band_alpha:   Прозрачность заливки полосы.
        show_rb:            Добавлять R_B в легенду фаз.
        show_rwp:           ``'legend'``, ``'text'`` или ``False``.
        show_weight:        Показывать массовую долю фаз в легенде.
        legend_no_overlap:  Расширять ylim, чтобы легенда не
                            перекрывала данные.
        legend_transparent: Прозрачный фон легенды.
        legend_alignment:   Выравнивание текста в легенде:
                            ``'left'``, ``'center'`` или ``'right'``.
        xlabel:             Подпись оси X.
        ylabel:             Подпись оси Y.
        panel_letters:      Строка символов для меток панелей.
        color_obs:          Цвет точек наблюдаемого профиля.
        color_calc:         Цвет линии рассчитанного профиля.
        color_diff:         Цвет разностной кривой.
        xlim:               Диапазон 2θ, градусы.
        ncols:              Число колонок (при n > 1).
        panel_size:         Размер одной панели (ш × в), дюймы.
                            Игнорируется если задан ``figsize``.
        figsize:            Явный размер фигуры (ш × в), дюймы.
        dpi:                Разрешение.
        yscale:             Функция преобразования оси Y.
                            Применяется к obs и calc после нормировки.
                            Примеры::

                                yscale=lambda y: y / 1000
                                yscale=np.sqrt
                                yscale=np.log10

        marker_size:        Размер маркеров наблюдаемого профиля (пункты²).
        calc_linewidth:     Толщина линии рассчитанного профиля.
        legend_loc:         Позиция легенды (строки matplotlib).
        show_panel_labels:  Буквенные метки панелей: (a), (b), …
        panel_label_position: Положение меток панелей: 'inside' (внутри осей, как изначально) или 'outside' (снаружи над левым верхним углом).
        report_path:        Путь к единому Markdown-отчёту (сводка и таблица параметров).
                            По умолчанию xrdplot_report.md в текущем каталоге; None отключает отчёт.
        save_docx:          Дополнительно конвертировать отчёт в .docx через Pandoc (по умолчанию False).
        table_fig_prefix:   Префикс номера рисунка в таблице (например, "1" для "Fig. 1a").
        gap_by_last_degrees: Интервал 2θ в конце дифрактограммы для расчета зазора между diff и obs/calc.
        legend_fontsize:    Глобальный размер шрифта легенды (в пунктах).
    """

    subtract_bkg: bool = False
    normalize: bool = False
    show_bragg: bool = True
    show_diff: bool = True
    show_sigma_band: bool = False
    sigma_band_multiplier: float = 3.0
    sigma_band_color: str = "gray"
    sigma_band_alpha: float = 0.25
    show_rb: bool = False
    show_rwp: str | bool = "legend"
    show_weight: bool = True
    show_mole_percentage: bool = False
    phase_ordering: Literal["global", "weight"] = "global"
    """
        phase_ordering:     Режим сортировки фаз на панелях:
                            'global' — одинаковый порядок для всех панелей (на основе первого упоминания);
                            'weight' — по убыванию массовой доли индивидуально для каждого файла.
    """
    legend_no_overlap: bool = True
    legend_transparent: bool = True
    legend_alignment: Literal["left", "center", "right"] = "right"
    legend_ncols: int = 1
    xlabel: str = "2θ, degrees"
    ylabel: str = "$I$, cts"
    panel_letters: str = "abcdefghijklmnopqrstuvwxyz"
    color_obs: str = "red"
    color_calc: str = "black"
    color_diff: str = "gray"
    xlim: tuple[float, float] = (15.0, 60.0)
    ncols: int = 2
    panel_size: tuple[float, float] = (4, 3.5)
    figsize: tuple[float, float] | None = None
    dpi: int | None = None
    yscale: Callable[[np.ndarray], np.ndarray] | None = None
    marker_size: float = 3.0
    calc_linewidth: float = 1.5
    legend_loc: LegendLoc = "best"
    show_panel_labels: bool = True
    panel_label_position: Literal["inside", "outside"] = "inside"
    report_path: str | Path | None = "xrdplot_report.md"
    save_docx: bool = False
    table_fig_prefix: str = "1"
    gap_by_last_degrees: float | None = None
    legend_fontsize: float | None = None


def _make_axes(fig: Figure, n: int, ncols: int) -> list[Axes]:
    nrows = math.ceil(n / ncols)
    last_k = n % ncols or ncols
    gs = gridspec.GridSpec(nrows, ncols * 2, figure=fig)
    axes: list[Axes] = []
    for idx in range(n):
        cell = divmod(idx, ncols)
        row, col = cell
        if row < nrows - 1 or last_k == ncols:
            ax = fig.add_subplot(gs[row, col * 2 : col * 2 + 2])
        else:
            offset = ncols - last_k
            c = idx - (nrows - 1) * ncols
            start = offset + c * 2
            ax = fig.add_subplot(gs[row, start : start + 2])
        axes.append(ax)
    first_axis = next(iter(axes))
    for ax in axes[1:]:
        ax.sharex(first_axis)
    return axes


def _info_markdown(
    diff: Diffractogram,
    show_weight: bool,
    show_mole_percentage: bool = False,
) -> list[str]:
    """Сводка по дифрактограмме в виде строк Markdown.

    Раньше функция печатала сводку в stdout, и потребитель, которому нужен
    машиночитаемый вывод, получал её как посторонний шум. Теперь она возвращает
    текст, а куда его писать — решает build_figure.
    """
    lines: list[str] = [f"## {diff.title or 'Diffractogram'}", ""]
    if diff.stats:
        s = diff.stats
        lines.append("**Статистика уточнения**")
        lines.append("")
        for nm, v in (("Rexp", s.Rexp), ("Rp", s.Rp), ("Rwp", s.Rwp), ("GOF", s.GOF)):
            lines.append(f"- {nm} = {v}" if v else f"- {nm} = —")
        lines.append("")
    if diff.phases:
        mole_percentages = diff.calculate_mole_percentages() if show_mole_percentage else {}
        lines.append("**Фазы**")
        lines.append("")
        for phase in diff.phases:
            raw_label = phase.pretty_name or phase.phase_id
            plain = raw_label.replace("$", "").replace("_", "").replace("^", "").replace("{", "").replace("}", "")
            p = phase.params
            parts: list[str] = []
            if p and p.Weight_Percentage and show_weight:
                w_str = p.Weight_Percentage.to_compact()
                mole_val = mole_percentages.get(phase.phase_id)
                if mole_val is not None:
                    parts.append(f"{w_str} wt.%")
                    parts.append(f"{mole_val.to_compact()} mol.%")
                else:
                    parts.append(f"{w_str}%")
            elif phase.phase_id in mole_percentages:
                mole_val = mole_percentages[phase.phase_id]
                parts.append(f"{mole_val.to_compact()} mol.%")

            suffix = f" — {', '.join(parts)}" if parts else ""
            lines.append(f"### {plain}{suffix}")
            if p:
                lines.extend(
                    f"- {item}"
                    for item in [
                        f"RB = {p.RBragg.to_sig_figs(2)}%" if p.RBragg else None,
                        f"SpaceGroup = {p.SpaceGroup}" if p.SpaceGroup else None,
                        f"a = {p.a}" if p.a else None,
                        f"b = {p.b}" if p.b else None,
                        f"c = {p.c}" if p.c else None,
                        f"V = {p.Volume}" if p.Volume else None,
                    ]
                    if item
                )
            lines.append("")
    return lines


def build_figure(
    diffractograms: list[Diffractogram],
    settings: Settings,
) -> Figure:
    """Создаёт многопанельную фигуру matplotlib.

    Args:
        diffractograms: Список дифрактограмм; порядок = порядок панелей.
        settings:       Глобальные настройки оформления.

    Returns:
        Готовый :class:`~matplotlib.figure.Figure`.
    """
    n = len(diffractograms)
    ncols = 1 if n == 1 else settings.ncols
    nrows = math.ceil(n / ncols)
    pw, ph = settings.panel_size
    figsize = settings.figsize or (pw * ncols, ph * nrows)

    if n == 1:
        created = plt.subplots(1, 1, figsize=figsize, dpi=settings.dpi)
        fig, ax0 = created
        axes: list[Axes] = [ax0]
    else:
        fig = plt.figure(figsize=figsize, dpi=settings.dpi)
        axes = _make_axes(fig=fig, n=n, ncols=ncols)

    def on_resize(event: Any) -> None:
        size_inches = fig.get_size_inches()
        w_in, h_in = size_inches
        logger.debug("Figure resized: %.2fx%.2f inches (%sx%s px)", w_in, h_in, event.width, event.height)

    fig.canvas.mpl_connect("resize_event", on_resize)

    # 1. Наполнение реестра цветов и сквозная раскраска фаз
    color_registry: dict[str, tuple | str] = {}
    for diff in diffractograms:
        for phase in diff.phases:
            if phase.color is None:
                phase.color = color_for(phase.phase_id, color_registry)
            else:
                color_registry[phase.phase_id] = phase.color

    # 2. Определение глобального порядка фаз для режима 'global'
    # Строится строго по порядку их первого физического появления на панелях (сверху вниз)
    global_phase_order: list[str] = []
    seen_phases: set[str] = set()
    for diff in diffractograms:
        for phase in diff.phases:
            if phase.phase_id not in seen_phases:
                seen_phases.add(phase.phase_id)
                global_phase_order.append(phase.phase_id)

    # 3. Применение выбранного режима сортировки и отрисовка панелей
    last_row_start = (nrows - 1) * ncols
    incomplete = n > 1 and n % ncols != 0
    penultimate_start = last_row_start - ncols
    plotters: list[Plot] = []
    report_sections: list[str] = []

    for i, (ax, diff) in enumerate(zip(axes, diffractograms, strict=True)):
        # Сортировка фаз на текущей панели
        if settings.phase_ordering == "weight":

            def get_weight(phase: Phase) -> float:
                if phase.params and phase.params.Weight_Percentage is not None:
                    return phase.params.Weight_Percentage.value
                return -1.0

            diff.phases = sorted(diff.phases, key=get_weight, reverse=True)
        else:  # settings.phase_ordering == 'global'
            order_index = {pid: idx for idx, pid in enumerate(global_phase_order)}
            diff.phases = sorted(
                diff.phases,
                key=lambda phase: order_index.get(phase.phase_id, len(global_phase_order)),
            )

        report_sections.extend(
            _info_markdown(
                diff,
                show_weight=settings.show_weight,
                show_mole_percentage=settings.show_mole_percentage,
            )
        )

        plotter = Plot(
            ax=ax,
            diffractogram=diff,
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
        plotters.append(plotter)
        plotter.draw_xrd(
            color_obs=settings.color_obs,
            color_calc=settings.color_calc,
            color_diff=settings.color_diff,
            show_diff=settings.show_diff,
            show_bragg=settings.show_bragg,
            marker_size=settings.marker_size,
            calc_linewidth=settings.calc_linewidth,
        )
        plotter.autoscale_y(show_diff=settings.show_diff, show_bragg=settings.show_bragg)

        if settings.show_rwp == "text":
            plotter.draw_labels()

        if settings.show_bragg:
            # Приоритет отдаем индивидуальной настройке, иначе используем глобальную
            fontsize = diff.legend_fontsize if diff.legend_fontsize is not None else settings.legend_fontsize

            legend_kwargs = {}
            if fontsize is not None:
                legend_kwargs["fontsize"] = fontsize
            if settings.legend_ncols > 1:
                legend_kwargs["ncol"] = settings.legend_ncols

            plotter.draw_phase_legend(
                loc=settings.legend_loc,
                show_rwp=(settings.show_rwp == "legend"),
                transparent=settings.legend_transparent,
                legend_alignment=settings.legend_alignment,
                **legend_kwargs,
            )

        plotter.draw_inset(settings)

        ax.tick_params(axis="both", which="both", direction="in", top=True, right=True)
        ax.set_xlim(*settings.xlim)
        ax.ticklabel_format(axis="y", style="plain")

        if settings.show_panel_labels:
            if settings.panel_label_position == "outside":
                # Размещаем снаружи над верхним левым углом (не перекрывает пики и тики)
                ax.set_title(
                    f"({settings.panel_letters[i]})",
                    loc="left",
                    fontsize=16,
                )
            else:
                # Изначальный вариант внутри области графика
                ax.text(
                    0.02,
                    0.98,
                    f"({settings.panel_letters[i]})",
                    transform=ax.transAxes,
                    va="top",
                    ha="left",
                    fontsize=16,
                )

        in_last = i >= last_row_start
        in_penult = incomplete and penultimate_start <= i < last_row_start
        if not in_last and not in_penult:
            ax.tick_params(labelbottom=False)

    if settings.show_bragg and settings.legend_no_overlap:
        fig.canvas.draw()
        renderer = fig.canvas.get_renderer()  # type: ignore[attr-defined]
        for p in plotters:
            p.make_room_for_legend(renderer=renderer)

    if n == 1:
        single_axis = next(iter(axes))
        single_axis.set_xlabel(settings.xlabel)
        single_axis.set_ylabel(settings.ylabel)
        syl = None
    else:
        syl = fig.supylabel(settings.ylabel)
        fig.supxlabel(settings.xlabel)
    plt.tight_layout()

    if incomplete and n % ncols == 1 and nrows >= 2 and syl is not None:
        fig.canvas.draw()
        main_axes = axes[:last_row_start]
        y_top = max(a.get_position().y1 for a in main_axes)
        y_bot = min(a.get_position().y0 for a in main_axes)
        position = syl.get_position()
        x, _ = position
        syl.set_position((x, (y_top + y_bot) / 2))

    # Единый Markdown-отчёт: сводка по панелям и таблица параметров в одном файле.
    # Вывод в stdout убран: функция возвращает Figure, а отчёт — это файл, который
    # можно приложить к работе или прочитать программой.
    if settings.report_path:
        from xrdplot.table import generate_parameter_table

        md_table = generate_parameter_table(
            diffractograms=diffractograms,
            settings=settings,
            fig_prefix=settings.table_fig_prefix,
            md_path=None,
        )
        report_path = Path(settings.report_path)
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text("\n\n".join([*report_sections, md_table]) + "\n", encoding="utf-8")
        logger.info("Report written to %s", report_path.resolve())

        if settings.save_docx:
            import subprocess

            docx_path = report_path.with_suffix(".docx")
            lua_filter = Path(__file__).resolve().parent / "docx_breaks.lua"
            cmd = ["pandoc", str(report_path)]
            if lua_filter.is_file():
                cmd.extend(["--lua-filter", str(lua_filter)])
            cmd.extend(["-o", str(docx_path)])
            try:
                subprocess.run(
                    cmd,
                    check=True,
                    capture_output=True,
                    text=True,
                )
                from xrdplot.docx_utils import add_table_borders

                add_table_borders(docx_path)
                logger.info("DOCX written to %s", docx_path.resolve())
            except FileNotFoundError:
                logger.error("pandoc not found in PATH; .docx was not generated")
            except subprocess.CalledProcessError as exc:
                logger.error("pandoc failed: %s", exc.stderr)

    return fig
