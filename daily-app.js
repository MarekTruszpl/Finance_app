// daily-app.js — вкладка «Расходы»: связывает хранилище (storage), правила (daily) и экран (daily-view).
// app.js только запускает этот модуль, обновляет его после смены данных и берёт из него данные для резервной копии.
import { DEFAULT_DAILY_CATEGORIES } from './defaults.js';
import {
  getDailyExpenses, saveDailyExpense, deleteDailyExpense, getCategories, seedSectionCategoriesIfMissing,
} from './storage.js';
import { today, getVisibleCategories } from './logic.js';
import {
  validateDailyExpense, monthOf, shiftMonth, formatMonthTitle, getMonthNav, sortDaily,
  expensesOfMonth, summarizeMonth, orderCategories,
} from './daily.js';
import { moneyAuto, formatDate } from './format.js';
import { showToast, confirmAction, attachNumberFormat } from './ui.js';
import * as view from './daily-view.js';

const SECTION = 'daily';

let expenses = [];
let categories = [];       // категории раздела (все, включая скрытые)
let shownMonth = null;     // 'ГГГГ-ММ'; null — текущий месяц
let editingId = null;      // id изменяемого расхода; null — новый
let hooks = { beforeChange: async () => {}, afterChange: () => {} };
let returnHook = null;     // что сделать после изменения, удаления или отмены, если расход открыли из «Аналитики»

const categoryName = (id) => categories.find((c) => c.id === id)?.name ?? 'Без категории';
const currentMonth = () => monthOf(today());
const activeMonth = () => shownMonth ?? currentMonth();

// ---------- Данные для резервной копии и напоминаний ----------
export const getDailyData = () => ({ dailyExpenses: expenses });
export const getDailyExpenseCount = () => expenses.length;
export const getDailyCategories = () => categories; // для общей статистики

// ---------- Показ ----------

// Плитки категорий: самые частые первыми; скрытая категория остаётся только у изменяемого расхода
function renderChips(selectedId) {
  const editing = expenses.find((e) => e.id === editingId);
  const visible = getVisibleCategories(categories, editing ? editing.category_id : null);
  view.fillCategoryChips(orderCategories(visible, expenses), selectedId);
}

function render() {
  const month = activeMonth();
  view.setMaxDate(today());
  view.renderMonth(
    {
      monthTitle: formatMonthTitle(month),
      nav: getMonthNav(expenses, month),
      summary: summarizeMonth(expenses, categories, month),
      expenses: sortDaily(expensesOfMonth(expenses, month)),
      categoryName,
    },
    { onSelectExpense: (e) => openForEdit(e) },
  );
}

function resetForm() {
  editingId = null;
  returnHook = null;
  renderChips(null);
  view.fillForm({ date: today(), categoryId: null, amount: '', comment: '' }, { isEdit: false });
}

// Загрузить всё из базы и перерисовать. Вызывается при запуске и после замены данных (восстановление копии)
export async function refreshDaily() {
  await seedSectionCategoriesIfMissing(SECTION, DEFAULT_DAILY_CATEGORIES);
  [expenses, categories] = await Promise.all([getDailyExpenses(), getCategories(SECTION)]);
  if (editingId !== null && !expenses.some((e) => e.id === editingId)) resetForm(); // расход исчез (например, восстановили копию)
  else renderChips(view.readForm().categoryId);
  render();
}

async function reloadAndRender() {
  expenses = await getDailyExpenses();
  render();
}

// ---------- Ввод ----------

// hook — вернуться туда, откуда открыли расход (список категории в «Аналитике»); из списка расходов hook не нужен
function openForEdit(expense, hook = null) {
  editingId = expense.id;
  returnHook = hook;
  renderChips(expense.category_id);
  view.fillForm(
    { date: expense.date, categoryId: expense.category_id, amount: expense.amount, comment: expense.comment },
    { isEdit: true },
  );
  window.scrollTo(0, 0);
  view.focusAmount();
}

// Открыть расход на изменение из другого места (из «Аналитики»); onDone вызывается после сохранения, удаления или отмены
export function editDailyExpense(id, onDone) {
  const expense = expenses.find((e) => e.id === id);
  if (!expense) return false;
  openForEdit(expense, onDone);
  return true;
}

async function handleSubmit() {
  const form = view.readForm();
  const category = categories.find((c) => c.id === form.categoryId);
  const input = editingId !== null ? { ...form, id: editingId } : form;
  const result = validateDailyExpense(input, category);
  if (!result.ok) {
    view.showErrors(result.errors);
    return;
  }
  view.showErrors({});
  try {
    await hooks.beforeChange();
    const id = await saveDailyExpense(result.expense);
    hooks.afterChange();
    const isEdit = editingId !== null;
    const hook = isEdit ? returnHook : null;
    // Расход мог попасть в другой месяц (дату изменили): показываем этот месяц, чтобы он был виден в списке
    const month = monthOf(result.expense.date);
    shownMonth = month === currentMonth() ? null : month;
    await reloadAndRender();
    resetForm();
    if (isEdit) {
      showToast('Изменения сохранены');
      if (hook) hook();
    } else {
      showToast('Расход сохранён', {
        label: 'Изменить',
        onClick: () => {
          const saved = expenses.find((e) => e.id === id);
          if (saved) openForEdit(saved);
        },
      });
    }
  } catch (err) {
    console.error(err);
    showToast('Не удалось сохранить. Подробности в консоли.');
  }
}

function handleCancel() {
  const hook = returnHook;
  resetForm();
  if (hook) hook();
}

async function handleDelete() {
  const expense = expenses.find((e) => e.id === editingId);
  if (!expense) return;
  if (!confirmAction(`Удалить расход ${moneyAuto(expense.amount)} от ${formatDate(expense.date)}? Это действие нельзя отменить.`)) return;
  try {
    await hooks.beforeChange();
    await deleteDailyExpense(expense.id);
    hooks.afterChange();
    const hook = returnHook;
    await reloadAndRender();
    resetForm();
    showToast('Расход удалён');
    if (hook) hook();
  } catch (err) {
    console.error(err);
    showToast('Не удалось удалить. Подробности в консоли.');
  }
}

// ---------- Месяцы ----------

function goMonth(direction) {
  const month = activeMonth();
  const nav = getMonthNav(expenses, month);
  if (direction < 0 ? !nav.canPrev : !nav.canNext) return;
  const target = direction < 0 ? nav.prevMonth : nav.nextMonth;
  shownMonth = target === currentMonth() ? null : target;
  render();
}

// ---------- Запуск ----------
// beforeChange — автокопия перед изменением данных; afterChange — отметить изменение для напоминания о копии
export async function initDaily({ beforeChange, afterChange }) {
  hooks = { beforeChange, afterChange };
  attachNumberFormat('df-amount', { decimals: 2 }); // деление на разряды при вводе
  view.bindDailyView({
    onSubmit: handleSubmit,
    onCancel: handleCancel,
    onDelete: handleDelete,
    onPrevMonth: () => goMonth(-1),
    onNextMonth: () => goMonth(1),
  });
  await refreshDaily();
  resetForm();
}
