"""
Генерация таблиц параметров уточнения в форматах Markdown и Word (через Pandoc).
"""
from __future__ import annotations

import logging
import math
from pathlib import Path
import re
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from xrdplot.models import Diffractogram, PhaseParams, RefinementStats
    from xrdplot.render import Settings


logger = logging.getLogger(__name__)


def _format_cell_parameters(p: PhaseParams) -> str:
    """Форматирует параметры ячейки с единицами измерения и переносом каждого параметра на новую строку."""
    if not p:
        return ""

    a_val = p.a.value if p.a else None
    b_val = p.b.value if p.b else None
    c_val = p.c.value if p.c else None

    parts = []
    if p.a:
        parts.append(f"*a* = {p.a.to_compact()} Å")

    # Отображаем b, только если оно физически отличается от a
    if p.b:
        if a_val is None or b_val is None or not math.isclose(b_val, a_val, abs_tol=1e-5):
            parts.append(f"*b* = {p.b.to_compact()} Å")

    # Отображаем c, только если оно физически отличается от a
    if p.c:
        if a_val is None or c_val is None or not math.isclose(c_val, a_val, abs_tol=1e-5):
            parts.append(f"*c* = {p.c.to_compact()} Å")

    if p.alpha and p.alpha.error and p.alpha.error > 0:
        parts.append(f"*α* = {p.alpha.to_compact()}°")
    if p.beta and p.beta.error and p.beta.error > 0:
        parts.append(f"*β* = {p.beta.to_compact()}°")
    if p.gamma and p.gamma.error and p.gamma.error > 0:
        parts.append(f"*γ* = {p.gamma.to_compact()}°")

    if p.Volume:
        parts.append(f"*V* = {p.Volume.to_compact()} Å³")

    return "<br>".join(parts)


def _format_stats(stats: RefinementStats | None) -> str:
    """Форматирует показатели сходимости в строку только из цифр."""
    if not stats:
        return ""
    parts = []
    for v in (stats.Rwp, stats.Rp, stats.GOF):
        if v is not None:
            parts.append(v.to_sig_figs(2))
    return ", ".join(parts)


def format_space_group(sg: str | None) -> str:
    """Преобразует символ пространственной группы в математический режим ($...$).

    Примеры:
        'P 21' -> '$P2_{1}$'
        'P 4/m m m' -> '$P4/mmm$'
        'P 21/c' -> '$P2_{1}/c$'
        'I a -3' -> '$Ia\\bar{3}$'
        'F m -3 m' -> '$Fm\\bar{3}m$'
        'P 63/m m c' -> '$P6_{3}/mmc$'
    """
    if not sg or str(sg).strip() in ("", "N/A", "None"):
        return "N/A"

    sg_str = str(sg).strip()
    if sg_str.startswith("$") and sg_str.endswith("$"):
        return sg_str

    # Моноклинная полная запись с осью b (P 1 21/c 1 -> P 21/c)
    m = re.match(r"^([PCIApcia])\s*1\s*(\S+)\s*1$", sg_str)
    if m:
        sg_str = f"{m.group(1).upper()} {m.group(2)}"

    canonical: str | None = None
    try:
        import gemmi

        sg_obj = gemmi.find_spacegroup_by_name(sg_str)
        if sg_obj:
            canonical = sg_obj.short_name()
            # Для гексагональной R-группы 'R -3 c' gemmi может вернуть 'H-3c'
            if sg_str.startswith("R") and canonical.startswith("H"):
                canonical = "R" + canonical[1:]
    except Exception:
        pass

    if not canonical:
        canonical = re.sub(r"\s+", "", sg_str)

    # Заменяем инверсионные оси: -1 -> \bar{1}, -3 -> \bar{3}, etc.
    res = re.sub(r"-(\d)", r"\\bar{\1}", canonical)

    # Заменяем винтовые оси: 21 -> 2_{1}, 31 -> 3_{1}, 63 -> 6_{3}, etc.
    res = re.sub(r"([2346])([1-5])", r"\1_{\2}", res)

    # Если уже были подстрочные индексы вида 2_1, нормализуем в 2_{1}
    res = re.sub(r"([2346])_(\d)", r"\1_{\2}", res)

    return f"${res}$"


def generate_parameter_table(
    diffractograms: list[Diffractogram],
    settings: Settings,
    fig_prefix: str = "1",
    md_path: str | Path | None = None,
    docx_path: str | Path | None = None,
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
        "Unit cell parameters",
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
        single_phase = len(diff.phases) == 1

        for idx, phase in enumerate(diff.phases):
            phase_name = phase.pretty_name or phase.phase_id
            p = phase.params
            weight_str = (
                "100"
                if single_phase
                else (p.Weight_Percentage.to_compact() if (p and p.Weight_Percentage) else "")
            )
            sg_str = format_space_group(p.SpaceGroup) if p else "N/A"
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

    if docx_path and md_path:
        docx_path = Path(docx_path)
        lua_filter = Path(__file__).resolve().parent / "docx_breaks.lua"
        cmd = ["pandoc", "-f", "markdown", "-t", "docx", str(md_path)]
        if lua_filter.is_file():
            cmd.extend(["--lua-filter", str(lua_filter)])
        cmd.extend(["-o", str(docx_path)])
        try:
            import subprocess

            subprocess.run(cmd, check=True, capture_output=True, text=True)
            from xrdplot.docx_utils import add_table_borders

            add_table_borders(docx_path)
            logger.info("Table DOCX written to %s", docx_path.resolve())
        except FileNotFoundError:
            logger.error("pandoc not found in PATH; .docx table was not generated")
        except subprocess.CalledProcessError as exc:
            logger.error("pandoc failed to generate table DOCX: %s", exc.stderr)

    return md_table
