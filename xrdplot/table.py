"""
Генерация таблиц параметров уточнения в форматах Markdown и Word (через Pandoc).
"""

from __future__ import annotations

import logging
import math
import re
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from xrdplot.models import Diffractogram, PhaseParams, RefinementStats
    from xrdplot.render import Settings


logger = logging.getLogger(__name__)


def _screw_axis_latex(match: re.Match[str], group: int) -> str:
    """Преобразует двухзначную винтовую ось (например, ``21``) в LaTeX-индекс ``2_1``."""
    digits = match.group(group)
    return f"{digits[:1]}_{{{digits[1:]}}}"


def _format_cell_parameters(p: PhaseParams) -> str:
    """Форматирует независимые параметры ячейки строго по 7 сингониям (Таблица 3.1 Мюллера)."""
    if not p:
        return ""

    from xrdplot.models import get_crystal_system

    has_sg = bool(p.SpaceGroup and str(p.SpaceGroup).strip() not in ("", "N/A", "None"))
    system = get_crystal_system(str(p.SpaceGroup)) if has_sg else None

    parts: list[str] = []
    if system == "cubic":
        if p.a:
            parts.append(f"*a* = {p.a.to_compact()} Å")
    elif system in ("tetragonal", "hexagonal"):
        if p.a:
            parts.append(f"*a* = {p.a.to_compact()} Å")
        if p.c:
            parts.append(f"*c* = {p.c.to_compact()} Å")
    elif system == "trigonal":
        is_rhombohedral = (
            p.a is not None
            and p.c is not None
            and p.alpha is not None
            and math.isclose(p.a.value, p.c.value, rel_tol=1e-4)
            and not math.isclose(p.alpha.value, 90.0, abs_tol=1e-2)
        )
        if p.a:
            parts.append(f"*a* = {p.a.to_compact()} Å")
        if is_rhombohedral and p.alpha:
            parts.append(f"*α* = {p.alpha.to_compact()}°")
        elif p.c:
            parts.append(f"*c* = {p.c.to_compact()} Å")
    elif system == "orthorhombic":
        for label, param in (("*a*", p.a), ("*b*", p.b), ("*c*", p.c)):
            if param:
                parts.append(f"{label} = {param.to_compact()} Å")
    elif system == "monoclinic":
        for label, param in (("*a*", p.a), ("*b*", p.b), ("*c*", p.c)):
            if param:
                parts.append(f"{label} = {param.to_compact()} Å")
        if p.gamma and not math.isclose(p.gamma.value, 90.0, abs_tol=1e-2):
            parts.append(f"*γ* = {p.gamma.to_compact()}°")
        elif p.alpha and not math.isclose(p.alpha.value, 90.0, abs_tol=1e-2):
            parts.append(f"*α* = {p.alpha.to_compact()}°")
        elif p.beta:
            parts.append(f"*β* = {p.beta.to_compact()}°")
    elif system == "triclinic":
        for label, param in (("*a*", p.a), ("*b*", p.b), ("*c*", p.c)):
            if param:
                parts.append(f"{label} = {param.to_compact()} Å")
        for label, param in (("*α*", p.alpha), ("*β*", p.beta), ("*γ*", p.gamma)):
            if param:
                parts.append(f"{label} = {param.to_compact()}°")
    else:
        # Fallback при отсутствии SpaceGroup
        a_val = p.a.value if p.a else None
        b_val = p.b.value if p.b else None
        c_val = p.c.value if p.c else None
        if p.a:
            parts.append(f"*a* = {p.a.to_compact()} Å")
        if p.b and (a_val is None or b_val is None or not math.isclose(b_val, a_val, abs_tol=1e-5)):
            parts.append(f"*b* = {p.b.to_compact()} Å")
        if p.c and (a_val is None or c_val is None or not math.isclose(c_val, a_val, abs_tol=1e-5)):
            parts.append(f"*c* = {p.c.to_compact()} Å")
        for label, param in (("*α*", p.alpha), ("*β*", p.beta), ("*γ*", p.gamma)):
            if param and ((param.error and param.error > 0) or not math.isclose(param.value, 90.0, abs_tol=1e-2)):
                parts.append(f"{label} = {param.to_compact()}°")

    if p.Volume:
        parts.append(f"*V* = {p.Volume.to_compact()} Å³")

    return "<br>".join(parts)


def _format_stats(stats: RefinementStats | None) -> str:
    """Форматирует показатели сходимости в строку только из цифр."""
    if not stats:
        return ""
    parts = [v.to_sig_figs(2) for v in (stats.Rwp, stats.Rp, stats.GOF) if v is not None]
    return ", ".join(parts)


def format_space_group(sg: str | None) -> str:
    r"""Преобразует символ пространственной группы в математический режим ($...$).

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

    # Моноклинная полная запись (уникальная ось b, c или a) для всех типов центрировки
    for pattern in (
        r"^([PABCIRFpabcirf])\s+1\s+(\S+)\s+1$",
        r"^([PABCIRFpabcirf])\s+1\s+1\s+(\S+)$",
        r"^([PABCIRFpabcirf])\s+(\S+)\s+1\s+1$",
    ):
        m = re.match(pattern, sg_str)
        if m:
            sg_str = f"{m.group(1).upper()} {m.group(2)}"
            break

    if " " in sg_str:
        # В записи с пробелами винтовые оси (21, 31, 32, 41..43, 61..65) стоят внутри одного токена,
        # а независимые направления симметрии (например, P 4 3 2, R 3 2, P 2 3) разделены пробелами.
        tokens = sg_str.split()
        if tokens:
            first_token, *other_tokens = tokens
            tokens = [first_token.upper(), *other_tokens]
        formatted_tokens: list[str] = []
        for tok in tokens:
            t = re.sub(r"([2346])_([1-5])", r"\1_{\2}", tok)
            t = re.sub(r"(?<![0-9_])(21|3[12]|4[123]|6[1-5])(?![0-9])", lambda m_s: _screw_axis_latex(m_s, 1), t)
            formatted_tokens.append(t)
        canonical = "".join(formatted_tokens)
    else:
        canonical = re.sub(r"([2346])_([1-5])", r"\1_{\2}", sg_str)
        canonical = re.sub(
            r"(21|3[12]|4[123]|6[1-5])(?=/)",
            lambda m_s: _screw_axis_latex(m_s, 1),
            canonical,
        )
        canonical = re.sub(
            r"^([PABCIRF])(21|3[12]|4[123]|6[1-5])$",
            lambda m_s: f"{m_s.group(1)}{_screw_axis_latex(m_s, 2)}",
            canonical,
        )

    # Заменяем инверсионные оси: -1 -> \bar{1}, -3 -> \bar{3}, -4 -> \bar{4}, -6 -> \bar{6}
    res = re.sub(r"-(\d)", r"\\bar{\1}", canonical)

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
    headers.extend(
        [
            "Space Group",
            "Unit cell parameters",
            "Rwp, Rp, χ²",
        ]
    )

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
                "100" if single_phase else (p.Weight_Percentage.to_compact() if (p and p.Weight_Percentage) else "")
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

            row.extend(
                [
                    sg_str,
                    cell_str,
                    stats_cell,
                ]
            )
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
