// category-detail-view.js — экран «Расходы категории»: список записей одной категории за выбранный период.
// Открывается нажатием на строку категории в «Аналитике». Данные приходят готовыми из stats.js / stats-general.js.
import { moneyAuto, formatDate, plural } from './format.js';

const $ = (id) => document.getElementById(id);

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// Строка списка, на которую можно нажать (мышью, пальцем или клавишей Enter / пробел)
export function makePressable(li, onSelect) {
  li.setAttribute('role', 'button');
  li.tabIndex = 0;
  li.addEventListener('click', onSelect);
  li.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect();
    }
  });
}

// title — название категории; source — раздел (пусто, если он и так понятен); rangeText — период;
// entries — [{ source, id, date, amount, note }], уже от новых к старым;
// onSelectEntry — нажатие на расход (открывается на изменение)
export function renderCategoryDetail({ title, source = '', rangeText, entries, onSelectEntry = () => {} }) {
  const total = Math.round(entries.reduce((sum, e) => sum + e.amount, 0) * 100) / 100;
  $('category-title').textContent = title;
  $('cd-total').textContent = moneyAuto(total);
  $('cd-sub').textContent = [
    source,
    `${entries.length} ${plural(entries.length, ['расход', 'расхода', 'расходов'])}`,
    rangeText,
  ].filter(Boolean).join(' · ');

  const list = $('cd-list');
  list.replaceChildren();
  if (entries.length === 0) {
    list.append(node('li', 'empty', 'За этот период расходов нет.'));
    return;
  }
  for (const e of entries) {
    const li = node('li');
    const body = node('div', 'hist-body');
    const top = node('div', 'hist-top');
    top.append(node('span', 'title', formatDate(e.date)), node('span', 'title', moneyAuto(e.amount)));
    body.append(top);
    if (e.note) body.append(node('div', 'sub', e.note));
    li.append(body);
    makePressable(li, () => onSelectEntry(e));
    list.append(li);
  }
}

export function onCategoryBack(callback) {
  $('category-back').addEventListener('click', callback);
}
