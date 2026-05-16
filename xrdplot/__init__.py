"""
xrdplot — публичный API пакета.

Пример использования
--------------------
from xrdplot import build_figure, DiffractogramConfig, PlotSettings
import matplotlib.pyplot as plt

fig = build_figure(
    diffractograms=[DiffractogramConfig(file="sample.txt")],
    settings=PlotSettings(lang="ru"),
)
plt.show()
"""
from .models import (
    ValueWithError,
    RefinementStats,
    PhaseParams,
    BraggAngles,
    XRDData,
)
from .parser import parse_xrd_file
from .plot import Plot, LayoutParams
from .render import DiffractogramConfig, PlotSettings, build_figure
from .localization import get_labels

__all__ = [
    # модели
    "ValueWithError",
    "RefinementStats",
    "PhaseParams",
    "BraggAngles",
    "XRDData",
    # парсер
    "parse_xrd_file",
    # рисование
    "Plot",
    "LayoutParams",
    # конфигурация
    "DiffractogramConfig",
    "PlotSettings",
    "build_figure",
    # локализация
    "get_labels",
]

__version__ = "0.1.0"
