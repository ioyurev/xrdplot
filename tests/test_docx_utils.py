import zipfile
from pathlib import Path

from xrdplot.docx_utils import add_table_borders


def test_add_table_borders(tmp_path: Path):
    docx_file = tmp_path / "test.docx"
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:body>'
        '<w:tbl>'
        '<w:tblPr><w:tblStyle w:val="Table"/><w:tblW w:type="pct" w:w="5000"/><w:tblLayout w:type="fixed"/></w:tblPr>'
        '<w:tblGrid><w:gridCol w:w="1320"/><w:gridCol w:w="1320"/></w:tblGrid>'
        '<w:tr><w:tc><w:tcPr><w:tcW w:type="dxa" w:w="1320"/></w:tcPr><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:tc></w:tr>'
        '</w:tbl>'
        '</w:body>'
        '</w:document>'
    )
    with zipfile.ZipFile(docx_file, "w", compression=zipfile.ZIP_DEFLATED) as z:
        z.writestr("word/document.xml", doc_xml.encode("utf-8"))

    add_table_borders(docx_file)

    with zipfile.ZipFile(docx_file, "r") as z:
        modified_xml = z.read("word/document.xml").decode("utf-8")

    assert "<w:tblBorders>" in modified_xml
    assert '<w:top w:val="single"' in modified_xml
    assert '<w:insideH w:val="single"' in modified_xml
    assert '<w:insideV w:val="single"' in modified_xml
    # Autofit checks
    assert '<w:tblLayout w:type="autofit" />' in modified_xml
    assert '<w:tblW w:type="auto" w:w="0" />' in modified_xml
    assert '<w:gridCol />' in modified_xml
    assert 'w:w="1320"' not in modified_xml
