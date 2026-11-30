// daily.js — правила и расчёты для ежедневных расходов. Чистые функции: без экрана и без базы.
// Расход: { id, date (ГГГГ-ММ-ДД), category_id, amount (в злотых), comment }
// Валюта одна (злотые), поэтому курса и пересчёта нет: это отличает раздел от поездок.
import { parseNumber, isRealDate, today } from './logic.js';

const round2 = (n) => Math.round(n * 100) / 100;

export const MAX_COMMENT = 200;
export const MAX_AMOUNT = 1000000; // защита от опечатки вроде лишних нулей

// ---------- Проверка ввода ----------

// input — { id?, date, amount, comment } из формы; category — выбранная категория (или undefined)
// Возвращает { ok: false, errors } или { ok: true, errors: {}, expense }.
export function validateDailyExpense(input, category, todayIso = today()) {
  const errors = {};

  const rawAmount = input.amount;
  const amount = parseNumber(rawAmount);
  if (Number.isNaN(amount)) errors.amount = 'Введите сумму числом';
  else if (amount <= 0) errors.amount = 'Сумма должна быть больше 0';
  else if (amount > MAX_AMOUNT) errors.amount = 'Слишком большая сумма. Проверьте, нет ли лишних нулей';
  else if (round2(amount) !== amount) errors.amount = 'Не больше двух знаков после запятой';

  if (!category) errors.category = 'Выберите категорию';

  if (!input.date) errors.date = 'Укажите дату';
  else if (!isRealDate(input.date)) errors.date = 'Неверная дата';
  else if (input.date > todayIso) errors.date = 'Дата не может быть в будущем';

  const comment = String(input.comment ?? '').trim();
  if (comment.length > MAX_COMMENT) errors.comment = `Комментарий не длиннее ${MAX_COMMENT} символов`;

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const expense = { date: input.date, category_id: category.id, amount, comment };
  if (input.id !== undefined) expense.id = input.id; // режим изменения
  return { ok: true, errors: {}, expense };
}

// ---------- Месяцы ----------
// Месяц — строка 'ГГГГ-ММ' (например '2026-11'): её легко сравнивать и сортировать как текст.

export const monthOf = (isoDate) => isoDate.slice(0, 7);

// shiftMonth('2026-12', 1) -> '2027-01'; shiftMonth('2026-01', -1) -> '2025-12'
export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

// '2026-11' -> 'Ноябрь 2026'
export function formatMonthTitle(month) {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

// Стрелки выбора месяца: назад можно, пока есть более ранние расходы; вперёд — не дальше текущего месяца
export function getMonthNav(expenses, month, todayIso = today()) {
  const current = monthOf(todayIso);
  const earliest = expenses.reduce((min, e) => (min === null || e.date < min ? e.date : min), null);
  return {
    prevMonth: shiftMonth(month, -1),
    nextMonth: shiftMonth(month, 1),
    canPrev: earliest !== null && monthOf(earliest) < month,
    canNext: month < current,
  };
}

// ---------- Списки и итоги ----------

// Новые сверху; при одной дате — позже добавленные выше
export function sortDaily(expenses) {
  return [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

export const expensesOfMonth = (expenses, month) => expenses.filter((e) => monthOf(e.date) === month);

// Итоги месяца. Возвращает { total, count, days, perDay, byCategory: [{ categoryId, name, total, share }] }
// days — за сколько дней считаем среднее: в текущем месяце по сегодняшний день, в прошлых — весь месяц.
export function summarizeMonth(expenses, categories, month, todayIso = today()) {
  const own = expensesOfMonth(expenses, month);
  const total = round2(own.reduce((sum, e) => sum + e.amount, 0));
  const sums = new Map();
  for (const e of own) sums.set(e.category_id, (sums.get(e.category_id) ?? 0) + e.amount);

  const byCategory = [...sums.entries()]
    .map(([categoryId, sum]) => ({
      categoryId,
      name: categories.find((c) => c.id === categoryId)?.name ?? 'Без категории',
      total: round2(sum),
      share: total > 0 ? sum / total : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const days = month === monthOf(todayIso) ? Number(todayIso.slice(8, 10)) : daysInMonth(month);
  return { total, count: own.length, days, perDay: days > 0 ? round2(total / days) : 0, byCategory };
}

// Порядок плиток в форме: самые частые категории первыми, при равенстве — как в списке категорий.
// Берём все расходы: порядок меняется медленно, и палец успевает привыкнуть.
export function orderCategories(categories, expenses) {
  const counts = new Map();
  for (const e of expenses) counts.set(e.category_id, (counts.get(e.category_id) ?? 0) + 1);
  return categories
    .map((category, index) => ({ category, index, count: counts.get(category.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .map((item) => item.category);
}
