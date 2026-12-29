import React, { useRef } from 'react';
import { UiLocale } from '../core/models';
import { useModalFocus } from './useModalFocus';

export interface HelpModalProps {
  open: boolean;
  locale: UiLocale;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, locale, onClose }) => {
  const isRu = locale === 'ru';
  const containerRef = useRef<HTMLDivElement | null>(null);
  useModalFocus(open, containerRef, onClose);

  if (!open) return null;
  const titleId = 'help-modal-title';

  return (
    <div className="modal-backdrop">
      <div
        ref={containerRef}
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-head">
          <h2 id={titleId}>
            {isRu ? 'Инструкция пользователя xrdplot' : 'xrdplot User Guide'}
          </h2>
        </div>

        <div className="modal-body">
          <section>
            <h3>{isRu ? '1. Загрузка данных' : '1. Loading Data'}</h3>
            <p>
              {isRu
                ? 'Перетащите в окно браузера файлы HighScore Plus (.HPF, .BAK), текстовые экспорты (*_XRD_Export.txt) или сохранённый проект (.json), либо нажмите кнопку «Загрузить файлы…». Вся обработка выполняется локально в браузере без отправки данных на сервер. Черновик работы автоматически сохраняется в браузере и восстанавливается при следующем открытии страницы.'
                : 'Drag and drop HighScore Plus project files (.HPF, .BAK), text exports (*_XRD_Export.txt), or saved project snapshots (.json) anywhere in the window, or click “Load files…”. All parsing and rendering happen locally in your browser. The draft is saved automatically and restored the next time you open the page.'}
            </p>
          </section>

          <section>
            <h3>
              {isRu
                ? '2. Подписи фаз и математический режим'
                : '2. Phase Labels & Math Mode'}
            </h3>
            <p>
              {isRu
                ? 'По умолчанию подпись фазы — эмпирическая химическая формула из файла HighScore Plus (например, Nd₂Se₃ с подстрочными индексами). В карточке фазы на вкладке «Панель» поле «Источник подписи» переключает режим «Формула» / «Своё обозначение»; поле «Своё обозначение» хранит введённый текст или исходное название фазы. Если формулы у нескольких фаз совпадают, карточка предлагает кнопку «Добавить пространственную группу»; при отсутствии формулы показывается прежнее обозначение и предупреждение.'
                : 'By default a phase label is the empirical chemical formula from the HighScore Plus file (for example, Nd₂Se₃ with subscripts). In the Panel tab phase card, the Label source field switches between Formula and Custom label; the Custom label field keeps the entered text or the original phase title. When several phases share the same formula, the card offers an Add space group button; if no formula is available, the previous label is shown with a warning.'}
            </p>
            <p>
              {isRu
                ? 'Пользовательское обозначение и подписи осей (вкладка «Макет») поддерживают LaTeX-подобную разметку для формул, индексов и пространственных групп:'
                : 'Custom labels and axis labels (Layout tab) support LaTeX-like markup for chemical formulas, indices, and space groups:'}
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
                  <td>
                    {isRu
                      ? 'Нижние _ и верхние ^ индексы внутри $...$'
                      : 'Subscripts _ and superscripts ^ inside $...$'}
                  </td>
                </tr>
                <tr>
                  <td><code>$I^{'{1/2}'}$, имп.$^{'{1/2}'}$</code></td>
                  <td><em>I</em><sup>1/2</sup>, имп.<sup>1/2</sup></td>
                  <td>
                    {isRu
                      ? 'Буквы внутри $...$ автоматически идут курсивом'
                      : 'Letters inside $...$ are italicized automatically'}
                  </td>
                </tr>
                <tr>
                  <td><code>$I_{'{\\text{отн.}}'}$ / усл. ед.</code></td>
                  <td><em>I</em><sub>отн.</sub> / усл. ед.</td>
                  <td>
                    {isRu
                      ? '\\text{...} отключает курсив внутри $...$'
                      : '\\text{...} renders upright text inside $...$'}
                  </td>
                </tr>
                <tr>
                  <td><code>$Fm\\bar{'{3}'}m$, $P2_{'{1}'}/c$</code></td>
                  <td><em>Fm</em>3&#x0304;<em>m</em>, <em>P</em>2<sub>1</sub>/<em>c</em></td>
                  <td>
                    {isRu
                      ? '\\bar{3} ставит черту инверсии над цифрой'
                      : '\\bar{3} adds an inversion bar above a digit'}
                  </td>
                </tr>
                <tr>
                  <td><code>*a* = 5.43 Å</code></td>
                  <td><em>a</em> = 5.43 Å</td>
                  <td>
                    {isRu
                      ? 'Звёздочки *...* делают фрагмент курсивным вне $...$'
                      : 'Asterisks *...* italicize text outside $...$'}
                  </td>
                </tr>
                <tr>
                  <td><code>2\\theta, \\alpha, \\sigma, \\times, \\pm, \\AA, \\deg, \\%</code></td>
                  <td>2θ, α, σ, ×, ±, Å, °, %</td>
                  <td>
                    {isRu ? 'Поддерживаемые греческие буквы и символы' : 'Supported Greek symbols and special characters'}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          <section>
            <h3>
              {isRu ? '3. Интерактивная работа на холсте и макет' : '3. Interactive Canvas & Layout'}
            </h3>
            <p>
              {isRu
                ? 'Панели, врезки и легенды можно настраивать мышью и клавиатурой; подписи и порядок панелей сохраняются в черновике.'
                : 'Panels, insets, and legends can be adjusted with the pointer or keyboard; labels and panel order are kept in the draft.'}
            </p>
            <ul>
              <li>
                {isRu
                  ? 'Вкладка «Файлы»: выбирайте панель кликом или клавишами Enter/Пробел; меняйте порядок кнопками ↑ / ↓ или удаляйте лишние (удаление можно отменить в баннере сообщения).'
                  : 'Files tab: select a panel by click or Enter/Space; reorder panels with ↑ / ↓ or remove them (the removal can be undone from the message banner).'}
              </li>
              <li>
                {isRu
                  ? 'Вкладка «Панель»: включите врезку (увеличенный фрагмент), задайте её диапазон 2θ и положение/размер числами или перетаскиванием на графике. На графике врезка двигается стрелками (Alt+стрелки — размер), легенда — стрелками (Backspace — сброс).'
                  : 'Panel tab: enable Inset zoom, set its 2θ range and position/size numerically or on the figure. On the figure, arrows move the inset (Alt+arrows resize it); arrows move the legend (Backspace resets it).'}
              </li>
              <li>
                {isRu
                  ? 'Легенду фаз можно свободно перетаскивать мышью по полю графика; сбросить её положение можно кнопкой «Сбросить положение легенды» над рисунком.'
                  : 'Phase legends can be dragged anywhere inside the panel; reset the offset with the Reset legend position button above the figure.'}
              </li>
              <li>
                {isRu
                  ? 'Вкладка «Макет»: выберите «Одиночный (1×1)», «Сетку (R×C)» (поддерживает объединение ячеек панели) или «Каскад (водопад)», задайте журнальный пресет ширины (85 / 140 / 180 мм) и ось 2θ (индивидуальную или общую).'
                  : 'Layout tab: switch between Single, Grid (supports panel cell spans), and Cascade (waterfall), pick a journal column width (85 / 140 / 180 mm), and choose per-panel or shared 2θ axes.'}
              </li>
            </ul>
          </section>

          <section>
            <h3>{isRu ? '4. Экспорт результатов' : '4. Exporting Figures & Tables'}</h3>
            <p>
              {isRu
                ? 'В меню «Экспорт» доступны векторный SVG, растровый PNG (150/300/600 dpi), векторный PDF со встроенным шрифтом DejaVu Sans (корректно выводит 2θ, Å, ° и кириллицу), таблица Word (.docx), Markdown-отчёт (.md), воспроизводимый Python-скрипт (.py) для десктопного xrdplot и снимок проекта (.json). Кнопка «Копировать таблицу для Word» находится в шапке таблицы параметров под рисунком. В меню «Действия» сброс оформления отделён от очистки файлов; оба действия можно отменить из баннера сообщения.'
                : 'The Export menu provides vector SVG, high-DPI PNG (150/300/600 dpi), vector PDF with embedded DejaVu Sans (renders 2θ, Å, °, and Cyrillic), Word table (.docx), Markdown report (.md), a reproducible Python script (.py) for desktop xrdplot, and a project snapshot (.json). The Copy table for Word button is in the parameter table header below the figure. The More menu keeps Reset styles separate from Clear files; both actions can be undone from the message banner.'}
            </p>
          </section>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn primary" onClick={onClose}>
            {isRu ? 'Закрыть' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
