import numpy as np
import matplotlib.pyplot as plt
from xrdplot import (
    build_figure,
    DiffractogramConfig,
    PlotSettings,
    PhaseStyle,
    ProfileColors,
    AxisLabels,
    LABELS_RU,
)

settings = PlotSettings(
    subtract_bkg=False,
    normalize=False,
    show_bragg=True,
    show_diff=True,
    show_rwp='legend',
    legend_no_overlap=True,
    legend_transparent=True,

    # Подписи осей — готовый русский набор
    labels=LABELS_RU,

    # Или полностью своё:
    # labels=AxisLabels(
    #     xlabel=r'2$\theta$, °',
    #     ylabel=r'$\sqrt{I}$, имп$^{1/2}$',
    #     panel_letters='абвгд',
    # ),

    # Цвета профилей
    colors=ProfileColors(obs='#222222', calc='crimson', diff='dimgray'),

    # Преобразование оси Y: делить на 1000
    yscale=lambda y: y / 1000,
    # Или: yscale=np.sqrt
    # Или: yscale=np.log10

    xlim=(10.0, 90.0),
    dpi=150,
    figsize=(10.0, 5.0),
    marker_size=3.0,
    show_panel_labels=True,
)

diffractograms = [
    DiffractogramConfig(
        file='Gd_OH_3_ErYbTm_20250225_123927_XRD_Export.txt',
        pretty_names={
            'Gd(OH)3': PhaseStyle(
                label=r'Gd(OH)$_3$: Yb$^{3+}$, Er$^{3+}$, Tm$^{3+}$',
                color='steelblue',
            ),
        },
        title='Гидроксид',
    ),
    DiffractogramConfig(
        file='Gd2O3_ErYbTm_20250225_112152_XRD_Export.txt',
        pretty_names={
            # имя задано, цвет — автоматический из цикла
            'Gd2O3': PhaseStyle(label=r'Gd$_2$O$_3$: Yb$^{3+}$, Er$^{3+}$, Tm$^{3+}$'),
        },
        title='Оксид',
    ),
]

fig = build_figure(diffractograms=diffractograms, settings=settings)
plt.savefig('figure.pdf', bbox_inches='tight')
plt.show()
