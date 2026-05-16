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
from xrdplot.models import BraggAngles as BraggAngles
from xrdplot.models import PhaseParams as PhaseParams
from xrdplot.models import PhaseStyle as PhaseStyle
from xrdplot.models import ProfileColors as ProfileColors
from xrdplot.models import RefinementStats as RefinementStats
from xrdplot.models import ValueWithError as ValueWithError
from xrdplot.models import XRDData as XRDData
from xrdplot.parser import parse_xrd_file as parse_xrd_file
from xrdplot.plot import LayoutParams as LayoutParams
from xrdplot.plot import Plot as Plot
from xrdplot.render import Diffractogram as Diffractogram
from xrdplot.render import Settings as Settings
from xrdplot.render import build_figure as build_figure

__all__ = [
    'ValueWithError', 'RefinementStats', 'PhaseParams', 'BraggAngles', 'XRDData',
    'PhaseStyle', 'ProfileColors',
    'parse_xrd_file',
    'Plot', 'LayoutParams',
    'Diffractogram', 'Settings', 'build_figure',
]

__version__ = '0.3.1'
