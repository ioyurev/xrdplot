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
from .models import BraggAngles as BraggAngles
from .models import PhaseParams as PhaseParams
from .models import PhaseStyle as PhaseStyle
from .models import ProfileColors as ProfileColors
from .models import RefinementStats as RefinementStats
from .models import ValueWithError as ValueWithError
from .models import XRDData as XRDData
from .parser import parse_xrd_file as parse_xrd_file
from .plot import LayoutParams as LayoutParams
from .plot import Plot as Plot
from .render import Diffractogram as Diffractogram
from .render import Settings as Settings
from .render import build_figure as build_figure

__all__ = [
    'ValueWithError', 'RefinementStats', 'PhaseParams', 'BraggAngles', 'XRDData',
    'PhaseStyle', 'ProfileColors',
    'parse_xrd_file',
    'Plot', 'LayoutParams',
    'Diffractogram', 'Settings', 'build_figure',
]

__version__ = '0.3.0'
