Быстрый старт
=============

Установка
---------

.. code-block:: bash

   pip install -e .

Минимальный пример
------------------

.. code-block:: python

   from xrdplot import build_figure, DiffractogramConfig, PlotSettings
   import matplotlib.pyplot as plt

   fig = build_figure(
       diffractograms=[DiffractogramConfig("sample.txt")],
       settings=PlotSettings(lang="ru", xlim=(10, 80)),
   )
   plt.show()
