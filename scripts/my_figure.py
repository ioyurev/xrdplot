"""
Пользовательский скрипт. Единственное, что меняется от рисунка к рисунку.
Весь остальной код — в установленном пакете xrdplot.
"""
import matplotlib.pyplot as plt
from xrdplot import build_figure, DiffractogramConfig, PlotSettings

settings = PlotSettings(
    subtract_bkg=False,
    normalize=False,
    show_bragg=True,
    show_diff=True,
    show_rwp=False,
    legend_no_overlap=False,
    lang='ru',
    xlim=(10.0, 90.0),
    dpi=150,
    figsize=(10.0, 5.0),
    yscale_1000=True,
    marker_size=3.0,
    show_panel_labels=False,
)

diffractograms = [
    DiffractogramConfig(
        file='Gd_OH_3_ErYbTm_20250225_123927_XRD_Export.txt',
    ),
    DiffractogramConfig(
        file='Gd2O3_ErYbTm_20250225_112152_XRD_Export.txt',
    ),
]

fig = build_figure(diffractograms=diffractograms, settings=settings)
plt.show()
