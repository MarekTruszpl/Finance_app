// daily-view.js — вкладка «Расходы»: форма ввода, итог месяца, список. Графики и разбивки — на вкладке «Статистика».
// Только показ и чтение полей: данных и правил здесь нет (они в daily.js, а сохранение — в daily-app.js).
import { moneyAuto, formatDate, plural } from './format.js';
import { iconKeyFor, buildCategoryIcon } from './category-icons.js';
import { longestWord, TILE_WORD_MAX } from './logic.js';
import { initComment, syncComment } from './autogrow.js';

const $ = (id) => document.getElementById(id);

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// Строка списка, на которую можно нажать (мышью, пальцем или клавишей Enter / пробел)
function pressable(li, onSelect) {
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

// ---------- Плитки категорий (сетка 3 в ряд, значок и название) ----------
// Выбранная категория — состояние самого экрана, поэтому хранится здесь, а не в daily-app.js
let selectedCategoryId = null;
const chipButtons = new Map(); // id категории -> кнопка

function paintChips() {
  for (const [id, button] of chipButtons) {
    const pressed = id === selectedCategoryId;
    button.setAttribute('aria-pressed', String(pressed));
    button.classList.toggle('cat-selected', pressed);
  }
}

function clearCategoryError() {
  $('error-df-categories').textContent = '';
  $('df-categories').setAttribute('aria-invalid', 'false');
}

export function setSelectedCategory(id) {
  selectedCategoryId = id != null && chipButtons.has(id) ? id : null;
  paintChips();
}

// categories — уже в нужном порядке (daily.orderCategories); selectedId — что выбрать сразу
export function fillCategoryChips(categories, selectedId = null) {
  chipButtons.clear();
  const buttons = categories.map((c) => {
    // Плитка одного размера: значок сверху, название под ним
    const button = node('button', 'cat-tile');
    const iconBox = node('span', 'cat-icon');
    iconBox.append(buildCategoryIcon(iconKeyFor(c.name)));
    button.append(iconBox, node('span', 'cat-name', c.name));
    button.title = c.name; // полное название видно при наведении, даже если плитка его обрезала
    if (longestWord(c.name).length > TILE_WORD_MAX) button.classList.add('cat-long'); // длинное слово: шрифт мельче
    button.type = 'button';
    button.value = String(c.id);
    button.addEventListener('click', () => {
      setSelectedCategory(c.id);
      clearCategoryError();
    });
    chipButtons.set(c.id, button);
    return button;
  });
  $('df-categories').replaceChildren(...buttons);
  setSelectedCategory(selectedId);
}

// ---------- Форма ----------
const FIELDS = { 'df-amount': 'amount', 'df-categories': 'category', 'df-comment': 'comment', 'df-date': 'date' };

// Ошибки под полями; курсор получает первое неверное поле (у плиток — первая плитка)
export function showErrors(errors) {
  for (const [id, key] of Object.entries(FIELDS)) {
    const message = errors[key] ?? '';
    $('error-' + id).textContent = message;
    $(id).setAttribute('aria-invalid', message ? 'true' : 'false');
  }
  const first = Object.keys(FIELDS).find((id) => errors[FIELDS[id]]);
  if (first === 'df-categories') [...chipButtons.values()][0]?.focus();
  else if (first) $(first).focus();
}

// values: { date, categoryId, amount, comment }; mode: { isEdit }
export function fillForm(values, { isEdit }) {
  $('df-banner').hidden = !isEdit;
  $('df-banner').textContent = 'Изменение расхода';
  $('df-amount').value = values.amount === '' ? '' : String(values.amount).replace('.', ',');
  $('df-comment').value = values.comment ?? '';
  syncComment('df-comment');
  $('df-date').value = values.date;
  setSelectedCategory(values.categoryId);
  $('df-cancel').hidden = !isEdit;
  $('df-delete').hidden = !isEdit;
  $('df-save').textContent = isEdit ? 'Сохранить изменения' : 'Сохранить';
  showErrors({});
}

export const readForm = () => ({
  amount: $('df-amount').value,
  categoryId: selectedCategoryId,
  comment: $('df-comment').value,
  date: $('df-date').value,
});

// Дата не может быть в будущем: в календаре эти дни недоступны
export const setMaxDate = (isoDate) => { $('df-date').max = isoDate; };
export const focusAmount = () => $('df-amount').focus();

// ---------- Месяц: итоги и список ----------

// model: { monthTitle, nav: { canPrev, canNext }, summary (summarizeMonth), expenses (отсортированные), categoryName(id) }
export function renderMonth(model, { onSelectExpense }) {
  const { monthTitle, nav, summary, expenses, categoryName } = model;
  $('daily-month-title').textContent = monthTitle;
  $('daily-month-prev').disabled = !nav.canPrev;
  $('daily-month-next').disabled = !nav.canNext;

  $('daily-total').textContent = moneyAuto(summary.total);
  $('daily-sub').textContent = summary.count === 0
    ? 'В этом месяце расходов нет'
    : `${summary.count} ${plural(summary.count, ['расход', 'расхода', 'расходов'])} · в среднем ${moneyAuto(summary.perDay)} в день`;

  // Расходы месяца: нажатие открывает расход на изменение
  const list = $('daily-list');
  list.replaceChildren();
  if (expenses.length === 0) list.append(node('li', 'empty', 'Введите сумму, выберите категорию и нажмите «Сохранить».'));
  for (const e of expenses) {
    const li = node('li');
    const body = node('div', 'hist-body');
    const top = node('div', 'hist-top');
    top.append(node('span', 'title', formatDate(e.date)), node('span', 'title', moneyAuto(e.amount)));
    body.append(top, node('div', 'sub', categoryName(e.category_id)));
    if (e.comment) body.append(node('div', 'hist-comment', e.comment));
    li.append(body);
    pressable(li, () => onSelectExpense(e));
    list.append(li);
  }
}

// ---------- Подключение событий ----------
// h — обработчики из daily-app.js
export function bindDailyView(h) {
  $('daily-form').addEventListener('submit', (event) => { event.preventDefault(); h.onSubmit(); });
  $('df-cancel').addEventListener('click', h.onCancel);
  $('df-delete').addEventListener('click', h.onDelete);
  $('daily-month-prev').addEventListener('click', h.onPrevMonth);
  $('daily-month-next').addEventListener('click', h.onNextMonth);

  // Красная подсказка поля исчезает, как только в нём что-то изменили (у плиток — при выборе, см. fillCategoryChips)
  for (const id of ['df-amount', 'df-comment', 'df-date']) {
    const clear = () => {
      $('error-' + id).textContent = '';
      $(id).setAttribute('aria-invalid', 'false');
    };
    $(id).addEventListener('input', clear);
    $(id).addEventListener('change', clear);
  }
}

initComment('df-comment');
