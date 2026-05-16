"""
xrdplot — визуализация XRD-данных (рефайнмент по Ритвельду).

Быстрый старт::

    from xrdplot import build_figure, DiffractogramConfig, PlotSettings
    from xrdplot import PhaseStyle, ProfileColors, AxisLabels, LABELS_RU
    import matplotlib.pyplot as plt
    import numpy as np

    fig = build_figure(
        diffractograms=[
            DiffractogramConfig(
                file='sample.txt',
                pretty_names={
                    'Gd2O3': PhaseStyle(label=r'Gd$_2$O$_3$', color='steelblue'),
                },
            ),
        ],
        settings=PlotSettings(
            labels=LABELS_RU,
            yscale=lambda y: y / 1000,
        ),
    )
    plt.show()
"""
from .models import ValueWithError, RefinementStats, PhaseParams, BraggAngles, XRDData
from .styles import AxisLabels, ProfileColors, PhaseStyle
from .parser import parse_xrd_file
from .plot import Plot, LayoutParams
from .render import (
    DiffractogramConfig,
    PlotSettings,
    build_figure,
    LABELS_EN,
    LABELS_RU,
)

__all__ = [
    # модели
    'ValueWithError', 'RefinementStats', 'PhaseParams', 'BraggAngles', 'XRDData',
    # стили
    'AxisLabels', 'ProfileColors', 'PhaseStyle',
    # парсер
    'parse_xrd_file',
    # рисование
    'Plot', 'LayoutParams',
    # сборка фигуры
    'DiffractogramConfig', 'PlotSettings', 'build_figure',
    # готовые наборы подписей
    'LABELS_EN', 'LABELS_RU',
]

__version__ = '0.2.0'
