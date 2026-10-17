"""Безголовый бэкенд matplotlib — выбор вызывающего, не библиотеки.

Пакет намеренно не вызывает ``matplotlib.use``: это сломало бы его PyQt6-GUI и
ненадёжно действует после импорта ``pyplot``. В тестах бэкенд фиксируется здесь,
до первого импорта ``xrdplot``.
"""

import matplotlib

matplotlib.use("Agg", force=True)


