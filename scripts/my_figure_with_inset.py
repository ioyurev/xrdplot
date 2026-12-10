import matplotlib.pyplot as plt

import xrdplot

# 1. Загружаем и парсим файлы данных
diff1 = xrdplot.parse_hsp_export(
    'Gd_OH_3_ErYbTm_20250225_123927_XRD_Export.txt',
    pretty_names={
        'Gd(OH)3': r'Gd(OH)$_3$: Yb$^{3+}$, Er$^{3+}$, Tm$^{3+}$',
    },
    title='Образец A (с врезкой)'
)

# Добавляем индивидуальную врезку для первой дифрактограммы.
# Автоматический подбор ylim адаптирует врезку под пики в диапазоне xlim.
diff1.inset = xrdplot.InsetSettings(
    xlim=(28.0, 33.0),
    bounds=(0.48, 0.45, 0.47, 0.47),
    show_diff=False,
    show_bragg=True
)

diff2 = xrdplot.parse_hsp_export(
    'Gd2O3_ErYbTm_20250225_112152_XRD_Export.txt',
    pretty_names={
        'Gd2O3': r'Gd$_2$O$_3$: Yb$^{3+}$, Er$^{3+}$, Tm$^{3+}$',
    },
    title='Образец B (без врезки)'
)
# Уменьшаем размер шрифта легенды фаз только для второй панели (индивидуальное переопределение)
diff2.legend_fontsize = 8.0

# 2. Строим двухпанельную фигуру
fig = xrdplot.build_figure(
    diffractograms=[diff1, diff2],
    settings=xrdplot.Settings(
        show_weight=True,
        show_diff=True,
        show_bragg=True,
        show_rwp='legend',
        legend_alignment='left',
        xlim=(10.0, 90.0),
        figsize=(12.0, 5.0),
        dpi=150,
        yscale=lambda y: y / 1000,
        ylabel='$I$ ×10$^3$, cts',
        marker_size=3.0,
        legend_fontsize=10.0,  # Глобальный размер шрифта легенды
    ),
)

plt.show()
