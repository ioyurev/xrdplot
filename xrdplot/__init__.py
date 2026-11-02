import logging

from xrdplot.models import (
    ValueWithError,
    RefinementStats,
    PhaseParams,
    Phase,
    Diffractogram,
    InsetSettings,
)
from xrdplot.parser import parse_hsp_export
from xrdplot.plot import Plot, LayoutParams
from xrdplot.render import Settings, build_figure
from xrdplot.table import format_space_group, generate_parameter_table
from xrdplot.docx_utils import add_table_borders

__all__ = [
    'ValueWithError', 'RefinementStats', 'PhaseParams', 'Phase', 'Diffractogram',
    'InsetSettings',
    'parse_hsp_export',
    'Plot', 'LayoutParams',
    'Settings', 'build_figure',
    'generate_parameter_table',
    'format_space_group',
    'add_table_borders',
]

__version__ = '0.5.0'

# Библиотека молчит по умолчанию. Без NullHandler stdlib-logging отдаёт записи
# lastResort-обработчику и печатает их в stderr при импорте пакета, то есть
# библиотека навязывает свой вывод. Куда их направить, решает приложение.
logging.getLogger(__name__).addHandler(logging.NullHandler())

