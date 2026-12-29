Интеграция и логирование
========================

Страница адресована разработчикам приложений и сервисов, которые используют ``xrdplot`` как библиотеку: она описывает подключение парсеров и построителя фигур, направление логов и обработку ошибок на границе с файлами.

Подключение библиотеки
----------------------

Импортируйте публичные функции и модели из пакета ``xrdplot``; выбор файлов, путей и параметров отображения остаётся в коде приложения. Пример ниже читает файл, строит фигуру и сохраняет её без показа окна.

.. code-block:: python

   from pathlib import Path

   import matplotlib

   matplotlib.use("Agg", force=True)

   from xrdplot import Settings, build_figure, parse_hpf

   diffractogram = parse_hpf(Path("sample.hpf"), title="Образец A")
   fig = build_figure(
       [diffractogram],
       settings=Settings(xlim=(10, 80), report_path="report.md"),
   )

Логирование
-----------

Библиотека пишет в стандартный логгер ``logging.getLogger("xrdplot")`` и объявляет на нём ``NullHandler`` в ``xrdplot/__init__.py``, поэтому по умолчанию не выводит сообщения в stderr. Приложение само определяет приёмник и уровень логирования. Для приложения на ``loguru`` сообщения стандартного логгера направляются через один обработчик:

.. code-block:: python

   import logging
   from loguru import logger


   class InterceptHandler(logging.Handler):
       def emit(self, record: logging.LogRecord) -> None:
           try:
               level = logger.level(record.levelname).name
           except ValueError:
               level = record.levelno
           frame, depth = logging.currentframe(), 2
           while frame is not None and frame.f_code.co_filename == logging.__file__:
               frame, depth = frame.f_back, depth + 1
           logger.opt(depth=depth, exception=record.exc_info).log(level, record.getMessage())


   package_logger = logging.getLogger("xrdplot")
   package_logger.addHandler(InterceptHandler())
   package_logger.setLevel(logging.INFO)
   package_logger.propagate = False

``loguru`` не используется внутри пакета: его публичный API — один глобальный логгер с общими приёмниками, поэтому библиотека либо меняла бы конфигурацию чужого процесса, либо зависела бы от приватного API.

Обработка ошибок
----------------

Повреждённый бинарный поток, неподдерживаемая версия HPF или некорректный счётчик точек скана прерывают разбор исключением ``HpfFormatError``. Отсутствие или ошибка разбора химической формулы не прерывает построение: фаза получает прежнюю подпись (``pretty_name`` или ``phase_id``), а в логгер записывается предупреждение. Пустой или неполный набор точек в текстовом экспорте фиксируется предупреждением, а не подменяется искусственными значениями.

Веб-приложение ``xrdplot`` использует те же парсеры в браузере и показывает предупреждения разбора в карточке фазы и журнале загрузки; при интеграции библиотеки проверяйте возвращаемые диагностические сообщения и настройте приёмник логгера ``xrdplot``.
