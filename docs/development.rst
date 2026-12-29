Разработка и проверки
=====================

Страница адресована участникам разработки репозитория: она описывает состав проекта, запуск тестов и статических проверок, сборку веб-приложения и Sphinx-документации. Архитектурные инварианты и правила изменений парсеров зафиксированы в ``AGENTS.md`` в корне репозитория.

Состав репозитория
------------------

Код разделён по поверхностям поставки: Python-библиотека, браузерное приложение, Sphinx-документация и тесты.

- ``xrdplot/`` — Python-пакет: модели ``models.py``, разбор и сокращение формул ``formula.py``, парсеры ``parser.py`` и ``hpf_parser.py``, отрисовка ``plot.py`` и ``render.py``, таблицы ``table.py``, GUI ``gui/``.
- ``web/`` — статическое веб-приложение Vite + React + TypeScript для GitHub Pages; пользовательская справка встроена в ``web/src/components/HelpModal.tsx``.
- ``docs/`` — исходники Sphinx-документации и API-описания; ``tests/`` — автотесты Python-пакета; ``hsp-export/`` — Pascal-скрипт экспорта HighScore Plus.

Тесты и статические проверки
----------------------------

Запускайте тесты и линтеры из корня репозитория; для Python-пакета используются ``pytest``, ``ruff`` и ``mypy`` с конфигурацией из ``pyproject.toml``.

.. code-block:: bash

   uv run pytest -q
   uv run ruff check xrdplot
   uv run mypy xrdplot

После изменения парсеров ``xrdplot/hpf_parser.py``, ``xrdplot/parser.py``, ``web/src/core/hpfParser.ts`` или ``web/src/core/txtParser.ts`` обязательна сверка разбора всех файлов локального каталога ``examples/`` обоими стеками по правилу из ``AGENTS.md``.

Веб-приложение
--------------

Веб-сборка проверяется командами ``typecheck``, ``test`` и ``build`` из каталога ``web``. Перед коммитом убедитесь, что меняются только файлы текущей задачи и сборка проходит без ошибок.

.. code-block:: bash

   npm --prefix web run typecheck
   npm --prefix web run test
   npm --prefix web run build

Документация
------------

Sphinx-документация собирается из ``docs/conf.py`` и страниц ``docs/*.rst``. Для локальной проверки ссылок и разметки выполните сборку HTML в каталог ``docs/_build/html``.

.. code-block:: bash

   uv run sphinx-build -b html docs docs/_build/html

Публикация веб-приложения на GitHub Pages выполняется workflow ``.github/workflows/deploy-pages.yml`` после отправки изменений в ``web/`` или сам workflow.
