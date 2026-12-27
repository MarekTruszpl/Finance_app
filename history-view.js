// history-view.js — вкладка "Журнал": записи выбранной категории (или все, или только топливо) на линии времени.
// Нажатие на запись открывает её на изменение (там же есть кнопка "Удалить запись").
// Данные приходят готовыми из stats.js (buildHistory).
import { num, moneyAuto, formatDate, plural } from './format.js';

const $ = (id) => document.getElementById(id);

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// options — [{ value, label }] из getHistoryOptions; selected — какое значение оставить выбранным
export function fillHistoryOptions(options, selected) {
  $('history-category').replaceChildren(
    ...options.map((o) => {
      const option = document.createElement('option');
      option.value = o.value;
      option.textContent = o.label;
      return option;
    }),
  );
  $('history-category').value = selected;
}

export function readHistorySelection() {
  return $('history-category').value;
}

export function onHistoryChange(callback) {
  $('history-category').addEventListener('change', callback);
}

// Иконки на линии времени: колонка для топлива, гаечный ключ для остального (рисуем линиями, цвет берут из темы)
const SVG_NS = 'http://www.w3.org/2000/svg';
const ICON_PATHS = {
  fuel: [
    'M5 20V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v15',
    'M4 20h10',
    'M7 8h4',
    'M13 9h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V9l-2.5-2.5',
  ],
  // мойка: машина под каплями воды
  wash: [
    'M7 3v2M12 2v3M17 3v2',
    'M5 17v-4l2-4h10l2 4v4z',
    'M5 13h14',
    'M7 17v2M17 17v2',
    'M8 15h.01M16 15h.01',
  ],
  regular: [
    'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  ],
};

function icon(kind) {
  const wrap = node('span', 'tl-icon');
  wrap.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const d of ICON_PATHS[kind] ?? ICON_PATHS.regular) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  wrap.append(svg);
  return wrap;
}

// Подпись под названием: у топлива литры, затем комментарий
const subtitle = (item) => [item.liters ? `${num(item.liters, 2)} л` : '', item.comment].filter(Boolean).join(' · ');

// model — результат buildHistory; onSelect получает запись, на которую нажали (она открывается на изменение)
// Каждая запись: иконка на линии времени и карточка «дата и пробег | название и подпись | сумма»
export function renderHistory(model, { onSelect }) {
  $('history-summary').textContent = model.count === 0
    ? ''
    : `${model.count} ${plural(model.count, ['запись', 'записи', 'записей'])} · всего ${moneyAuto(model.total)}`;

  const list = $('history-list');
  list.replaceChildren();

  if (model.count === 0) {
    list.append(node('li', 'empty', 'Здесь пока нет записей.'));
    return;
  }

  for (const item of model.items) {
    const li = node('li', 'tl-item');
    li.setAttribute('role', 'button');
    li.tabIndex = 0;

    const when = node('div', 'tl-when');
    when.append(node('div', 'tl-date', formatDate(item.date)), node('div', 'tl-km', `${num(item.mileage)} км`));

    const main = node('div', 'tl-main');
    main.append(node('div', 'tl-title', item.categoryName));
    const sub = subtitle(item);
    if (sub) main.append(node('div', 'tl-sub', sub));

    const card = node('div', 'tl-card');
    card.append(when, main, node('div', 'tl-amount', moneyAuto(item.amount, item.currency)));

    li.append(icon(/мойк/i.test(item.categoryName) ? 'wash' : item.kind), card);
    li.addEventListener('click', () => onSelect(item.record));
    li.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSelect(item.record);
      }
    });
    list.append(li);
  }
}
