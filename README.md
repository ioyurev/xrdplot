# xrdplot

Инструмент для визуализации и анализа данных рентгеновской дифракции (XRD), оптимизированный для работы с результатами полнопрофильного анализа (Rietveld refinement).

## Особенности

- **Модульная архитектура**: Четкое разделение между данными, парсингом и визуализацией.
- **Профессиональная графика**: Построение графиков публикационного качества с использованием Matplotlib.
- **Поддержка нескольких фаз**: Автоматическое управление цветами и легендами для сложных смесей.
- **Обработка ошибок**: Встроенная поддержка величин с погрешностями (Value ± Error).
- **Готовность к GUI**: Ядро пакета отделено от интерфейса, что позволяет использовать его как в скриптах, так и в интерактивных приложениях.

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
from xrdplot import build_figure, DiffractogramConfig, PlotSettings

# Настройки отображения
settings = PlotSettings(
    lang='ru',
    xlim=(10.0, 90.0),
    yscale_1000=True,
    show_diff=True,
    show_bragg=True
)

# Список файлов для отрисовки
diffractograms = [
    DiffractogramConfig(file='sample_1.txt', title='Образец A'),
    DiffractogramConfig(file='sample_2.txt', title='Образец B'),
]

# Сборка фигуры
fig = build_figure(diffractograms, settings)
plt.show()
```

## Структура проекта

- `xrdplot/` — Основной код пакета.
  - `models.py` — Доменные модели (XRDData, PhaseParams).
  - `parser.py` — Логика чтения файлов экспорта.
  - `plot.py` — Компонент отрисовки одного графика.
  - `render.py` — Высокоуровневая сборка многопанельных фигур.
  - `gui/` — Графический интерфейс (PyQt6).
- `scripts/` — Примеры пользовательских скриптов.
- `hsp-export/` — Скрипт экспорта данных для HighScore Plus.

## Разработка

Для проверки качества кода используются `ruff` и `mypy`:

```bash
uv run ruff check xrdplot --fix
uv run mypy xrdplot
```

## Лицензия

MIT
