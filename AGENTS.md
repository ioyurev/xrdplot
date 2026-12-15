# Проектное дополнение: xrdplot

Библиотека для публикационной визуализации порошковых дифрактограмм (XRD),
профилей Ритвельда (с полосой счётной статистики $\pm3\sigma$) и форматирования
кристаллографических таблиц DOCX (`Python 3.11+`, `matplotlib`, `numpy>=1.26`,
`pymatgen`, `uncertainties`, опционально `PyQt6`).

## Команды запуска, тестов и проверок

- Модульные тесты: `uv run --directory projects/xrdplot pytest -q`
- Линтер и проверка типов: `uv run --directory projects/xrdplot ruff check .` и
  `uv run --directory projects/xrdplot mypy xrdplot`
- Проверка зависимостей и покрытия (из корня Control Plane):
  `uv run --no-sync python scripts/check_deps.py projects/xrdplot/pyproject.toml`
  и `uv run --no-sync python scripts/check_context_coverage.py projects/xrdplot`
- Веб-приложение (`web/`): `npm --prefix projects/xrdplot/web run test`,
  `npm --prefix projects/xrdplot/web run typecheck` и
  `npm --prefix projects/xrdplot/web run build`
- Автономная отправка в `origin` (исключение из общего запрета `git push` в
  регламенте Git Control Plane): после успешных проверок приёмки, локального
  коммита в `projects/xrdplot` и сверки авторства разрешён автономный
  `git -C projects/xrdplot push origin master` в оба `pushurl`-зеркала
  (`gitflic.ru` и `github.com`), а при изменениях `web/**` или
  `.github/workflows/deploy-pages.yml` --- также контроль запуска сборки
  GitHub Pages (`deploy-pages.yml`).

## Архитектурные границы и инварианты (SSOT)

- Пользовательское руководство и примеры API --- [`README.md`](README.md) и
  `docs/`.
- `xrdplot/models.py`, `xrdplot/parser.py` и `xrdplot/hpf_parser.py` --- структуры
  данных дифрактограмм (`Diffractogram`, `Settings`, `PhaseParams`), прямой разбор
  бинарных файлов `.hpf` / `.bak` (`parse_hpf`) и текстовых экспортов HighScore
  Plus (`hsp-export/export_data.pas`).
- `web/` --- статическое клиентское приложение (Vite + React + TypeScript + SVG)
  для GitHub Pages с браузерным парсером `.hpf` / `*_XRD_Export.txt`, экспортом
  `SVG`/`PNG`/`PDF`/`.py` и клиентской генерацией таблиц `.docx`.
- `xrdplot/plot.py`, `xrdplot/render.py`, `xrdplot/colors.py` --- отрисовка
  одиночных и многопанельных фигур `matplotlib` без вызова `matplotlib.use(...)`
  внутри библиотеки.
- `xrdplot/table.py`, `xrdplot/docx_utils.py`, `xrdplot/docx_breaks.lua` ---
  генерация и автоподгонка таблиц параметров Ритвельда и пространственных групп
  для рукописей DOCX/Pandoc.

## Ловушки среды и ограничения (Gotchas)

- Нижняя граница `numpy>=1.26` в `pyproject.toml` намеренно совместима как с
  `NumPy 1.26` (окружение `GSAS-II` в скилле `xrd-analysis`), так и с
  `NumPy 2.x`: поднимать floor выше `1.26` запрещено.
- Библиотека не фиксирует бэкенд `matplotlib.use("Agg")` внутри `xrdplot/`: в
  безголовых скриптах и тестах (`tests/conftest.py`) бэкенд `Agg` задаётся
  вызывающей стороной до импорта `xrdplot`.
- В `web/` для векторного PDF-экспорта в `svg2pdf.js` используется числовой
  сдвиг `dy` (атрибут `baseline-shift` библиотекой не поддерживается), а для
  `vitest`/ESM требуется алиас `svg2pdf.js/dist/svg2pdf.es.min.js` в
  `vite.config.ts`.
- Данные несимметризованных структур (`P 1`) из `.HPF` не модифицируются и не
  скрываются при парсинге и выводе таблиц.
- Формат бинарных файлов `.HPF` v6 (HighScore Plus `3.0.5` / `PowDLL`): пролог
  после `TScanPoint` имеет переменную длину, поэтому блок глобальных параметров
  ищется по паре последовательных `TRefinable` (`Zero Shift*` и `Specimen
  Displacement*`), а не по жёсткому смещению; в конце `TPhase` перед `uid` и
  `sgCode` читаются 5 библиографических `LStr` (могут быть непустыми у CIF с
  литературной ссылкой); у сканов без ESD флаг `f3` (`+39`) может быть равен
  `1` при нулях `esd = 0.0`, поэтому `sigma` принимается только при наличии
  положительных значений `esd > 0`.
