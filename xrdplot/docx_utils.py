"""Утилиты для постобработки документов DOCX, сгенерированных Pandoc."""
from __future__ import annotations

import logging
import re
import zipfile
from pathlib import Path

logger = logging.getLogger(__name__)

TBL_BORDERS_XML = (
    '<w:tblBorders>'
    '<w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
    '<w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
    '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
    '<w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
    '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
    '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
    '</w:tblBorders>'
)


def format_docx_tables(
    docx_path: str | Path,
    borders: bool = True,
    autofit: bool = True,
) -> None:
    """Настраивает таблицы в документе DOCX (ECMA-376).

    - borders: добавляет видимые границы сетки всем ячейкам таблицы.
    - autofit: переключает ширину таблицы и столбцов в автоматический режим
      по содержимому (AutoFit), отключая фиксированные ширины.
    """
    p = Path(docx_path)
    if not p.is_file():
        return

    temp_path = p.with_suffix(".tmp.docx")

    def _format_tbl_pr(m: re.Match[str]) -> str:
        tbl_pr = m.group(0)

        if autofit:
            if re.search(r'<w:tblW\s+[^/>]*/>', tbl_pr):
                tbl_pr = re.sub(
                    r'<w:tblW\s+[^/>]*/>',
                    '<w:tblW w:type="auto" w:w="0" />',
                    tbl_pr,
                )
            else:
                tbl_pr = tbl_pr[:-10] + '<w:tblW w:type="auto" w:w="0" />' + '</w:tblPr>'

            if '<w:tblLayout' in tbl_pr:
                tbl_pr = re.sub(
                    r'<w:tblLayout\s+[^/>]*/>',
                    '<w:tblLayout w:type="autofit" />',
                    tbl_pr,
                )
            else:
                tbl_pr = tbl_pr[:-10] + '<w:tblLayout w:type="autofit" />' + '</w:tblPr>'

        if borders and "<w:tblBorders>" not in tbl_pr and "<w:tblBorders/>" not in tbl_pr:
            tbl_pr = tbl_pr[:-10] + TBL_BORDERS_XML + '</w:tblPr>'

        return tbl_pr

    try:
        with zipfile.ZipFile(p, "r") as zin, zipfile.ZipFile(
            temp_path, "w", compression=zipfile.ZIP_DEFLATED
        ) as zout:
            for item in zin.infolist():
                content = zin.read(item.filename)
                if item.filename == "word/document.xml":
                    xml_text = content.decode("utf-8")
                    xml_text = re.sub(
                        r"<w:tblPr>.*?</w:tblPr>",
                        _format_tbl_pr,
                        xml_text,
                        flags=re.DOTALL,
                    )
                    if autofit:
                        # Удаляем жесткую фиксацию ширин колонок в tblGrid
                        xml_text = re.sub(
                            r'<w:gridCol\s+w:w="\d+"\s*/>',
                            '<w:gridCol />',
                            xml_text,
                        )
                        # Удаляем жесткую фиксацию ширин ячеек tcW, если есть
                        xml_text = re.sub(
                            r'<w:tcW\s+[^/>]*/>',
                            '',
                            xml_text,
                        )
                    content = xml_text.encode("utf-8")
                zout.writestr(item, content)
        temp_path.replace(p)
    except (zipfile.BadZipFile, OSError, KeyError, UnicodeDecodeError) as exc:
        if temp_path.exists():
            temp_path.unlink()
        logger.warning("Failed to format tables in %s: %s", p, exc)


def add_table_borders(docx_path: str | Path) -> None:
    """Алиас для обратной совместимости: форматирует таблицы с границами и autofit."""
    format_docx_tables(docx_path, borders=True, autofit=True)
