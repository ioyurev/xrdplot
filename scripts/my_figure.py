import numpy as np
import matplotlib.pyplot as plt
import xrdplot

fig = xrdplot.build_figure(
    diffractograms=[
        xrdplot.Diffractogram(
            file='Gd_OH_3_ErYbTm_20250225_123927_XRD_Export.txt',
            pretty_names={
                'Gd(OH)3': xrdplot.PhaseStyle(
                    label=r'Gd(OH)$_3$: Yb$^{3+}$, Er$^{3+}$, Tm$^{3+}$',
                    color='steelblue',
                ),
            },
            title='Hydroxide',
        ),
        xrdplot.Diffractogram(
            file='Gd2O3_ErYbTm_20250225_112152_XRD_Export.txt',
            pretty_names={
                'Gd2O3': xrdplot.PhaseStyle(label=r'Gd$_2$O$_3$: Yb$^{3+}$, Er$^{3+}$, Tm$^{3+}$'),
            },
            title='Oxide',
        ),
    ],
    settings=xrdplot.Settings(
        show_diff=True,
        show_bragg=True,
        show_rwp='legend',
        xlim=(10.0, 90.0),
        figsize=(10.0, 5.0),
        dpi=150,
        yscale=lambda y: y / 1000,
        ylabel='$I$ ×10$^3$, cts',
        marker_size=3.0,
        colors=xrdplot.ProfileColors(obs='#222222', calc='crimson'),
    ),
)

plt.show()
