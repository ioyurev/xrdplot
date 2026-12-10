import React from 'react';
import { UiLocale } from '../core/models';

export interface HelpModalProps {
  open: boolean;
  locale: UiLocale;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, locale, onClose }) => {
  if (!open) return null;
  const isRu = locale === 'ru';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isRu ? 'Инструкция пользователя' : 'User Guide'}
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{isRu ? 'Инструкция пользователя xrdplot' : 'xrdplot User Guide'}</h2>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="modal-body">
          <section>
            <h3>{isRu ? '1. Загрузка данных' : '1. Loading Data'}</h3>
            <p>
              {isRu
                ? 'Перетащите в окно браузера файлы HighScore Plus (.HPF, .BAK), текстовые экспорты (*_XRD_Export.txt) или сохранённый проект (.json), либо нажмите кнопку «+ Загрузить .HPF / .TXT». Вся обработка выполняется локально в браузере без отправки данных на сервер.'
                : 'Drag and drop HighScore Plus project files (.HPF, .BAK), text exports (*_XRD_Export.txt), or saved project snapshots (.json) anywhere in the window, or click "+ Load .HPF / .TXT". All parsing and rendering happen locally in your browser.'}
            </p>
          </section>

          <section>
            <h3>{isRu ? '2. Синтаксис математического режима и формул' : '2. Math Mode & Chemical Formula Syntax'}</h3>
            <p>
              {isRu
                ? 'В полях названий фаз (вкладка «Панель») и подписях осей (вкладка «Макет») поддерживается LaTeX-подобная разметка для формул, индексов и пространственных групп:'
                : 'Phase names (Panel tab) and axis labels (Layout tab) support LaTeX-like markup for chemical formulas, indices, and space groups:'}
            </p>
            <table className="param-table help-table">
              <thead>
                <tr>
                  <th>{isRu ? 'Ввод в поле' : 'Input syntax'}</th>
                  <th>{isRu ? 'Результат' : 'Rendered output'}</th>
                  <th>{isRu ? 'Назначение' : 'Usage'}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>Gd$_2$O$_3$: Yb$^{'{3+}'}$</code></td>
                  <td>Gd<sub>2</sub>O<sub>3</sub>: Yb<sup>3+</sup></td>
                  <td>{isRu ? 'Нижние _ и верхние ^ индексы внутри $...$' : 'Subscripts _ and superscripts ^ inside $...$'}</td>
                </tr>
                <tr>
                  <td><code>$I^{'{1/2}'}$, имп.$^{'{1/2}'}$</code></td>
                  <td><em>I</em><sup>1/2</sup>, имп.<sup>1/2</sup></td>
                  <td>{isRu ? 'Буквы внутри $...$ автоматически идут курсивом' : 'Letters inside $...$ are italicized automatically'}</td>
                </tr>
                <tr>
                  <td><code>$I_{'{\\text{отн.}}'}$ / усл. ед.</code></td>
                  <td><em>I</em><sub>отн.</sub> / усл. ед.</td>
                  <td>{isRu ? '\\text{...} отключает курсив внутри $...$' : '\\text{...} renders upright text inside $...$'}</td>
                </tr>
                <tr>
                  <td><code>$Fm\\bar{'{3}'}m$, $P2_{'{1}'}/c$</code></td>
                  <td><em>Fm</em>3&#x0304;<em>m</em>, <em>P</em>2<sub>1</sub>/<em>c</em></td>
                  <td>{isRu ? '\\bar{3} ставит черту инверсии над цифрой' : '\\bar{3} adds an inversion bar above a digit'}</td>
                </tr>
                <tr>
                  <td><code>*a* = 5.43 Å</code></td>
                  <td><em>a</em> = 5.43 Å</td>
                  <td>{isRu ? 'Звёздочки *...* делают фрагмент курсивным вне $...$' : 'Asterisks *...* italicize text outside $...$'}</td>
                </tr>
                <tr>
                  <td><code>2\\theta, \\alpha, \\sigma, \\times, \\pm, \\AA, \\deg, \\%</code></td>
                  <td>2θ, α, σ, ×, ±, Å, °, %</td>
                  <td>{isRu ? 'Поддерживаемые греческие буквы и символы' : 'Supported Greek symbols and special characters'}</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section>
            <h3>{isRu ? '3. Интерактивная работа на холсте и макет' : '3. Interactive Canvas & Layout'}</h3>
            <ul>
              <li>
                {isRu
                  ? 'Вкладка «Файлы»: меняйте порядок панелей кнопками ↑ / ↓ или удаляйте лишние.'
                  : 'Files tab: reorder panels with ↑ / ↓ or remove panels.'}
              </li>
              <li>
                {isRu
                  ? 'Вкладка «Панель»: включите врезку (Inset) и задайте её диапазон 2θ; саму рамку врезки можно перетаскивать и растягивать за синий маркер в правом верхнем углу прямо на рисунке.'
                  : 'Panel tab: enable Inset zoom and set its 2θ limits; drag the inset box or resize it via its top-right handle directly on the SVG canvas.'}
              </li>
              <li>
                {isRu
                  ? 'Легенду фаз можно свободно перетаскивать мышью по полю графика; при необходимости сдвиг сбрасывается во вкладке «Панель».'
                  : 'Phase legends can be dragged anywhere inside the panel; reset the offset in the Panel tab if needed.'}
              </li>
              <li>
                {isRu
                  ? 'Вкладка «Макет»: выберите «Одиночный (1×1)», «Сетку (R×C)» (поддерживает colSpan/rowSpan у панелей) или «Каскад (водопад)», задайте журнальный пресет ширины (85 / 140 / 180 мм) и ось 2θ (индивидуальную или общую).'
                  : 'Layout tab: switch between Single, Grid (supports panel colSpan/rowSpan), and Cascade (waterfall), pick a journal column width (85 / 140 / 180 mm), and choose per-panel or shared 2θ axes.'}
              </li>
            </ul>
          </section>

          <section>
            <h3>{isRu ? '4. Экспорт результатов' : '4. Exporting Figures & Tables'}</h3>
            <p>
              {isRu
                ? 'Доступны векторный SVG, растровый PNG (150/300/600 dpi), векторный PDF со встроенным шрифтом DejaVu Sans (корректно выводит 2θ, Å, ° и кириллицу), Markdown-отчёт (.md), таблица Word (.docx), кнопка копирования HTML-таблицы в буфер для прямой вставки в Word, воспроизводимый Python-скрипт (.py) для десктопного xrdplot и снимок проекта (.json).'
                : 'Export vector SVG, high-DPI PNG (150/300/600 dpi), vector PDF with embedded DejaVu Sans (renders 2θ, Å, °, and Cyrillic), Markdown report (.md), Word table (.docx), direct Word HTML clipboard copy, reproducible Python script (.py), and project snapshot (.json).'}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
