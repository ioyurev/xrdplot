"""
Генерация таблиц параметров уточнения в форматах Markdown и Word (через Pandoc).
"""
from __future__ import annotations

import logging
import math
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from xrdplot.models import Diffractogram, PhaseParams, RefinementStats
    from xrdplot.render import Settings


logger = logging.getLogger(__name__)


def _format_cell_parameters(p: PhaseParams) -> str:
    """Форматирует параметры ячейки согласно правилу:

    если b и/или c равны a (с точностью до 1e-5), они скрываются.
    Использует встроенный метод округления .to_compact() для ошибок.
    """
    if not p:
        return ""

    a_val = p.a.value if p.a else None
    b_val = p.b.value if p.b else None
    c_val = p.c.value if p.c else None

    parts = []
    if p.a:
        parts.append(f"a = {p.a.to_compact()}")

    # Отображаем b, только если оно физически отличается от a
    if p.b:
        if a_val is None or b_val is None or not math.isclose(b_val, a_val, abs_tol=1e-5):
            parts.append(f"b = {p.b.to_compact()}")

    # Отображаем c, только если оно физически отличается от a
    if p.c:
        if a_val is None or c_val is None or not math.isclose(c_val, a_val, abs_tol=1e-5):
            parts.append(f"c = {p.c.to_compact()}")

    if p.alpha and p.alpha.error and p.alpha.error > 0:
        parts.append(f"α = {p.alpha.to_compact()}°")
    if p.beta and p.beta.error and p.beta.error > 0:
        parts.append(f"β = {p.beta.to_compact()}°")
    if p.gamma and p.gamma.error and p.gamma.error > 0:
        parts.append(f"γ = {p.gamma.to_compact()}°")

    if p.Volume:
        parts.append(f"V = {p.Volume.to_compact()}")

    return ", ".join(parts)


def _format_stats(stats: RefinementStats | None) -> str:
    """Форматирует показатели сходимости в строку только из цифр."""
    if not stats:
        return ""
    parts = []
    for v in (stats.Rwp, stats.Rp, stats.GOF):
        if v is not None:
            parts.append(v.to_sig_figs(2))
    return ", ".join(parts)


def generate_parameter_table(
    diffractograms: list[Diffractogram],
    settings: Settings,
    fig_prefix: str = "1",
    md_path: str | Path | None = None,
) -> str:
    """Генерирует сводную таблицу параметров образцов в формате Markdown (Pipe Table).

    Для объединения строк в рамках одного рисунка (панели) ячейки "Fig. no" и
    "Rwp, Rp, χ²" заполняются только для первой фазы, а для последующих фаз
    оставляются пустыми.
    """
    headers = [
        "Fig. no",
        "Phase",
        "Contents, weight %",
    ]
    if settings.show_mole_percentage:
        headers.append("Contents, mol %")
    headers.extend([
        "Space Group",
        "Unit cell parameters, and volume, Å/Å³",
        "Rwp, Rp, χ²",
    ])

    md_lines = []
    # Шапка таблицы
    md_lines.append("| " + " | ".join(headers) + " |")
    md_lines.append("| " + " | ".join(["---"] * len(headers)) + " |")

    for i, diff in enumerate(diffractograms):
        panel_letter = settings.panel_letters[i]
        fig_no = f"Fig. {fig_prefix}{panel_letter}"

        if not diff.phases:
            continue

        stats_str = _format_stats(diff.stats)
        mole_percentages = diff.calculate_mole_percentages() if settings.show_mole_percentage else {}

        for idx, phase in enumerate(diff.phases):
            phase_name = phase.pretty_name or phase.phase_id
            p = phase.params
            weight_str = p.Weight_Percentage.to_compact() if (p and p.Weight_Percentage) else ""
            sg_str = (p.SpaceGroup if p else None) or "N/A"
            cell_str = _format_cell_parameters(p) if p else ""

            # Выводим Fig. no и статистику только для первой фазы панели
            fig_cell = fig_no if idx == 0 else ""
            stats_cell = stats_str if idx == 0 else ""

            row = [
                fig_cell,
                phase_name,
                weight_str,
            ]
            if settings.show_mole_percentage:
                mole_val = mole_percentages.get(phase.phase_id)
                mole_str = mole_val.to_compact() if mole_val else ""
                row.append(mole_str)

            row.extend([
                sg_str,
                cell_str,
                stats_cell,
            ])
            md_lines.append("| " + " | ".join(row) + " |")

    md_table = "\n".join(md_lines)

    # Запись в файл Markdown для последующей конвертации через Pandoc
    if md_path:
        md_path = Path(md_path)
        md_path.write_text(md_table, encoding="utf-8")

    return md_table
