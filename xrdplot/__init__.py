"""
xrdplot — визуализация XRD-данных (рефайнмент по Ритвельду).

Весь публичный API доступен напрямую через модуль::

    import xrdplot

    fig = xrdplot.build_figure(
        diffractograms=[
            xrdplot.Diffractogram('sample.txt'),
        ],
        settings=xrdplot.Settings(),
    )
"""
from .models import (
    ValueWithError,
    RefinementStats,
    PhaseParams,
    BraggAngles,
    XRDData,
    PhaseStyle,
    ProfileColors,
)
from .parser import parse_xrd_file
from .plot import Plot, LayoutParams
from .render import Diffractogram, Settings, build_figure

__all__ = [
    'ValueWithError', 'RefinementStats', 'PhaseParams', 'BraggAngles', 'XRDData',
    'PhaseStyle', 'ProfileColors',
    'parse_xrd_file',
    'Plot', 'LayoutParams',
    'Diffractogram', 'Settings', 'build_figure',
]

__version__ = '0.3.0'
