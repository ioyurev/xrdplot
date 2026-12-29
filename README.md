# xrdplot

Инструмент для визуализации и анализа данных рентгеновской дифракции (XRD), оптимизированный для работы с результатами полнопрофильного анализа (Rietveld refinement).

## Особенности

- **Модульная архитектура**: Четкое разделение между данными, парсингом (как текстовых экспортов, так и напрямую бинарных файлов `.HPF` / `.BAK` через `parse_hpf`) и визуализацией.
- **Веб-приложение (GitHub Pages)**: Интерактивный клиентский редактор в `web/` с загрузкой `.HPF` / `*_XRD_Export.txt`, настройкой панелей и врезок, экспортом `SVG`/`PNG`/`PDF`/`.docx`/`.py`.
- **Профессиональная графика**: Построение графиков публикационного качества с использованием Matplotlib.
- **Поддержка нескольких фаз**: Автоматическое управление цветами и легендами для сложных смесей; подпись фазы по умолчанию — эмпирическая химическая формула из файла (`Chemical Formula`/`Formula`), с обратимым переключением на пользовательское обозначение.
- **Обработка ошибок**: Встроенная поддержка величин с погрешностями (Value ± Error).
- **Готовность к GUI**: Ядро пакета отделено от интерфейса, что позволяет использовать его как в скриптах, так и в интерактивных приложениях.
- **Полоса ожидаемого разброса счётной статистики (±3σ)**: опциональная заливка на панели остатка (`Settings(show_sigma_band=True, sigma_band_multiplier=3.0)`). Это не доверительный интервал параметров модели: σ берётся из `Diffractogram.sigma`, а при её отсутствии — по Пуассону из наблюдённых отсчётов.
- **Тесты**: `pytest`; безголовый бэкенд фиксируется в `tests/conftest.py`, а не внутри библиотеки.

## Установка

Рекомендуется использовать [uv](https://github.com/astral-sh/uv) для управления зависимостями.

```bash
# Установите пакет в редактируемом режиме
uv pip install -e .

# Если вам нужен GUI (в разработке)
uv pip install -e ".[gui]"
```

## Быстрый старт

Создайте скрипт (например, `plot_my_data.py`):

```python
import matplotlib.pyplot as plt
from xrdplot import build_figure, parse_hsp_export, Settings

# Настройки отображения
settings = Settings(
    xlim=(10.0, 90.0),
    yscale=lambda y: y / 1000,
    ylabel='$I$ ×10$^3$, cts',
    show_diff=True,
    show_bragg=True
)

# Загрузка и парсинг файлов экспорта HighScore Plus
diffractograms = [
    parse_hsp_export('sample_1.txt', title='Образец A'),
    parse_hsp_export('sample_2.txt', title='Образец B'),
]

# Сборка фигуры
fig = build_figure(diffractograms, settings)
plt.show()
```

## Headless-рендеринг

Пакет намеренно не вызывает `matplotlib.use(...)`: выбор бэкенда остаётся за вызывающим, иначе ломается интерактивная работа и GUI. В безголовом окружении (CI, скрипты, пакетная обработка серии) бэкенд выбирается **до** импорта пакета:

```bash
MPLBACKEND=Agg uv run python plot_my_data.py
```

или первой строкой скрипта:

```python
import matplotlib
matplotlib.use("Agg", force=True)
```

## Структура проекта

- `xrdplot/` — Основной код пакета.
  - `models.py` — Доменные модели (`Diffractogram`, `PhaseParams`, `ValueWithError`).
  - `parser.py` — Логика чтения текстовых файлов экспорта.
  - `hpf_parser.py` — Прямой парсер бинарных проектов HighScore Plus (`.HPF` / `.BAK`).
  - `plot.py` — Компонент отрисовки одного графика.
  - `render.py` — Высокоуровневая сборка многопанельных фигур.
  - `gui/` — Графический интерфейс (PyQt6).
- `web/` — Клиентское веб-приложение (Vite + React + TypeScript) для GitHub Pages.
- `scripts/` — Примеры пользовательских скриптов.
- `hsp-export/` — Скрипт экспорта данных для HighScore Plus.
- `tests/` — Тесты (`pytest`); бэкенд `Agg` фиксируется в `tests/conftest.py`.

## Отчёт вместо stdout

`build_figure` не печатает сводку. Она и таблица параметров собираются в один markdown-файл:

| `Settings.report_path` | что происходит |
| --- | --- |
| `"xrdplot_report.md"` (по умолчанию) | сводка по панелям и таблица параметров пишутся в этот файл в текущем каталоге |
| любой другой путь | отчёт пишется туда |
| `None` | отчёта нет, функция только возвращает `Figure` |

`Settings.save_docx=True` дополнительно конвертирует отчёт в `.docx` через Pandoc; по умолчанию выключено, потому что это внешняя утилита и побочный файл. Раньше конвертация запускалась всегда и при отсутствии `pandoc` молча ничего не создавала.

## Логирование

Библиотека пишет в стандартный логгер `logging.getLogger("xrdplot")` и объявляет на нём `NullHandler` в `xrdplot/__init__.py`, то есть **по умолчанию молчит**. Это не мелочь: без `NullHandler` stdlib-logging отдаёт записи lastResort-обработчику и печатает их в stderr уже при импорте, то есть библиотека начинает навязывать свой вывод.

Куда направить эти записи, решает приложение. Для приложения на `loguru` это один обработчик:

```python
import logging
from loguru import logger

class InterceptHandler(logging.Handler):
    def emit(self, record):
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
```

Почему не `loguru` внутри пакета: локального логгера в `loguru` нет (публичный API — один глобальный `logger`, а приёмники живут в общем `Core`), поэтому библиотека либо меняла бы конфигурацию чужого процесса, либо зависела от приватного API.

## Ограничения и планы

- **Каскад с вертикальным сдвигом** (наложение нормализованных профилей серии на одну ось) не реализован: `build_figure` строит сетку панелей, а не «водопад». Записано как TODO.
- **Поточечная σ — необязательна**: схема экспорта 2.1 пишет колонку `ObservedESD` (и ключ `HasESD` в `[STATISTICS]`), но только если ESD есть у всех точек. Старые файлы схемы 2.0 её не содержат — тогда `Diffractogram.sigma` остаётся `None`, а полоса строится по Пуассону `√Y_obs`. Колонка с дырами отбрасывается целиком с предупреждением: полоса без провалов лучше частичной.
- **Полоса рисуется только на линейной оси**: при `yscale` (`sqrt`, `log10`) остаток вокруг нуля не определён — пакет пишет предупреждение и полосу не рисует.

## Разработка

Для проверки качества кода используются `ruff` и `mypy`:

```bash
uv run ruff check xrdplot --fix
uv run mypy xrdplot
```

## Лицензия

MIT
