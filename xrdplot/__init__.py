import logging

from xrdplot.docx_utils import add_table_borders
from xrdplot.hpf_parser import HpfFormatError, parse_hpf
from xrdplot.models import (
    Diffractogram,
    InsetSettings,
    LabelSource,
    Phase,
    PhaseParams,
    RefinementStats,
    ValueWithError,
)
from xrdplot.parser import parse_hsp_export
from xrdplot.plot import LayoutParams, Plot
from xrdplot.render import Settings, build_figure
from xrdplot.table import format_space_group, generate_parameter_table

__all__ = [
    "Diffractogram",
    "HpfFormatError",
    "InsetSettings",
    "LabelSource",
    "LayoutParams",
    "Phase",
    "PhaseParams",
    "Plot",
    "RefinementStats",
    "Settings",
    "ValueWithError",
    "add_table_borders",
    "build_figure",
    "format_space_group",
    "generate_parameter_table",
    "parse_hpf",
    "parse_hsp_export",
]

__version__ = "0.5.0"

# Библиотека молчит по умолчанию. Без NullHandler stdlib-logging отдаёт записи
# lastResort-обработчику и печатает их в stderr при импорте пакета, то есть
# библиотека навязывает свой вывод. Куда их направить, решает приложение.
logging.getLogger(__name__).addHandler(logging.NullHandler())
