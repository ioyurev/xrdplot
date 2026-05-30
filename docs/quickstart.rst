Быстрый старт
=============

Установка
---------

.. code-block:: bash

   pip install -e .

Минимальный пример
------------------

.. code-block:: python

   from xrdplot import build_figure, parse_hsp_export, Settings
   import matplotlib.pyplot as plt

   fig = build_figure(
       diffractograms=[
           parse_hsp_export("sample.txt", title="Образец")
       ],
       settings=Settings(xlim=(10, 80)),
   )
   plt.show()
