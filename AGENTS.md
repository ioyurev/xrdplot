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
- После любого изменения парсеров (`xrdplot/hpf_parser.py`, `xrdplot/parser.py`,
  `web/src/core/hpfParser.ts`, `web/src/core/txtParser.ts`) обязателен прогон
  разбора всех файлов локального каталога `examples/` (он в `.gitignore`)
  обоими стеками — Python-пакетом и веб-парсером — со сверкой по каждому файлу
  числа точек, диапазона 2θ, числа фаз, весовых долей, Rwp и наличия `sigma`;
  исключение при разборе или расхождение метрик означает, что изменение парсера
  не готово.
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
- `xrdplot/formula.py` --- разбор, эмпирическое сокращение и math-разметка
  химических формул фаз.
- Контракт подписи фазы: `PhaseParams.chemical_formula` хранит эмпирическую
  формулу из поля состава файла с сохранённым порядком элементов, а
  `Phase.display_label()` выводит её через math-разметку с подстрочными
  индексами. По умолчанию действует `LabelSource.FORMULA`; явно переданный в
  парсер `pretty_names` переводит указанные фазы в `LabelSource.CUSTOM` с
  сохранением текста; при отсутствии формулы выводится `pretty_name` либо
  `phase_id` и пишется предупреждение.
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
  положительных значений `esd > 0`; счётчик точек скана продублирован в полях
  заголовка `TScanPoint` `+149`, `+153`, `+189`, `+197` и в части файлов
  (например, сохранённых после правки скана) основная пара `+149`/`+189`
  обнуляется при `+153 = +197 = N`, поэтому число точек — наибольшее
  положительное значение из четырёх полей в пределах потока.
- В HPF строка состава фазы — третья `LStr` после `Roughness`: заголовок
  читается с `roughness.end + 49`, имя — с `+28` от конца заголовка, формула —
  с `+8` от конца имени. Порядок элементов сохраняется из этой строки; атомная
  таблица может иметь другой порядок.

<!-- TODO:
# Поддержка многоскановых файлов HPF и верификация флага ObservedESD

Назначение: расширить бинарные парсеры `.hpf` / `.bak` в Python-пакете и веб-приложении на выбор дополнительных датасетов (`NoOfVisibleScans > 1`) и верифицировать чтение поточечных погрешностей `ObservedESD` на реальном файле HighScore Plus с `HasESD = True`.

## Основание

Текущие парсеры (`xrdplot/hpf_parser.py` и `web/src/core/hpfParser.ts`) верифицированы на основном датасете `Dataset 0` (`AnchorDataset`) и на файлах без сохранённых поточечных погрешностей (`HasESD = False`). Смещения заголовков `Dataset 1+` в хвосте бинарного потока после блока уточнения Ритвельда и фактическое значение флага `f3` (`TScanPoint` offset `+39`) при `HasESD = True` не подтверждены на реальных файлах HighScore Plus.

## Требуемый результат

1. Снять бинарный дамп смещений дополнительных датасетов на реальном `.hpf` с `NoOfVisibleScans > 1` и верифицировать извлечённые профили против эталонного экспорта `*_XRD_Export.txt`.
2. Проверить значение флага `f3` и поля `esd` (`offset +58`) на реальном `.hpf` с `HasESD = True` против колонки `ObservedESD` текстового экспорта схемы 2.1.
3. Добавить параметр выбора индекса датасета в `parse_hpf(...)` (`xrdplot/hpf_parser.py`), `parseHpfBuffer(...)` (`web/src/core/hpfParser.ts`) и выпадающий переключатель датасетов в `web/src/App.tsx`.
4. Покрыть многоскановый поток и поток с `HasESD = True` модульными тестами в `tests/test_hpf_parser.py` и `web/src/core/parsers.test.ts`.

## Границы

- Формат текстового экспорта `hsp-export/export_data.pas` и обратная совместимость со старыми версиями HighScore Plus ниже версии формата `6` не изменяются.
- Редактирование и сохранение файлов `.hpf` обратно в бинарный формат не выполняется.

## Приоритет

Средний (выполняется при появлении реального многосканового `.hpf` и файла с `HasESD = True`).

## Связанные материалы

- `xrdplot/hpf_parser.py`
- `tests/test_hpf_parser.py`
- `web/src/core/hpfParser.ts`
- `web/src/core/parsers.test.ts`
- `web/src/App.tsx`

## Критерий завершения

Парсеры Python и веб-приложения выбирают любой скан из многосканового `.hpf`, корректно извлекают `ObservedESD` на подтверждённом реальном файле, все тесты `pytest` и `vitest` проходят с кодом `0`, после чего данный файл удаляется.
-->

<!-- TODO:
# Z и FormulaMass при дробных заселённостях

У фазы с частичным заполнением позиций (пример: `Nd2Se3`, Wyckoff `12a`, SOF `0.889` в `examples/4675_ndse_iz_ampuly_d01.HPF`) `infer_formula_units_z` возвращает `1`, поэтому `FormulaMass` равна массе всей ячейки (≈2802 г/моль вместо ≈525 для Nd2Se3). Нужно решить, как выводить Z и массу формульной единицы при дробных заселённостях (помечать Z как неопределённое либо нормализовать по целевому составу) синхронно в `xrdplot/hpf_parser.py` и `web/src/core/hpfParser.ts`.
-->

<!-- TODO:
# Формат пространственной группы в веб- и Python-парсерах

`spaceGroupFromHspCode` (`web/src/core/crystallography.ts`) возвращает символы с пробелами (`A m m 2`, `P -3 m 1`, `I -4 3 d`, `P 1`), а Python-парсер (`xrdplot/hpf_parser.py` через pymatgen) — компактные (`Amm2`, `P-3m1`, `I-43d`, `P1`). Семантика корректна в обоих случаях, различие только в представлении. Нужно решить: нормализовать вывод веб-парсера под компактную запись и обновить `web/src/core/parsers.test.ts` либо зафиксировать форматирование HSP как осознанное.
-->

<!-- TODO:
# Реальные txt-примеры для проверки txt-парсеров

В локальном каталоге `examples/` сейчас только `.HPF`, поэтому правило проверки парсеров по всем файлам `examples/` не покрывает ветки `xrdplot/parser.py` и `web/src/core/txtParser.ts` на реальных файлах — только на синтетических тестах. При появлении реального `*_XRD_Export.txt` и сохранённого проекта `.json` добавить их в `examples/` и сверить оба стека.
-->
