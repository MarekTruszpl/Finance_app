// stats-general.js — подсчёты для режима «Общие расходы» на вкладке «Статистика».
// Склеивает три источника в один список и считает по нему итоги, графики и разбивки.
// Только данные на входе и результат на выходе: без экрана и без базы, поэтому всё проверяется тестами.
import {
  getPeriod, groupRanges, cumulativeByDay, rangeText, monthNavigation, amountOf,
  trendPeriod } from './stats.js';
import { carMoneyRecords, tripFuelExpenses } from './trip-fuel.js';
import { num, moneyAuto } from './format.js';
import { BASE_CURRENCY } from './defaults.js';

const round2 = (n) => Math.round(n * 100) / 100;
const parse = (isoDate) => isoDate.split('-').map(Number);

// Источники расходов. Порядок — порядок столбиков, плиток и строк списка.
export const SOURCES = [
  { key: 'car', label: 'Автомобиль' },
  { key: 'daily', label: 'Ежедневные' },
  { key: 'trips', label: 'Поездки' },
];
const sourceLabel = (key) => SOURCES.find((s) => s.key === key)?.label ?? key;

// Приводит расходы всех разделов к одному виду:
// { id, date, amount (в злотых), source, categoryId, key ('раздел:категория'), categoryName, note }
// Поездки считаем по amount_base: он уже пересчитан в злотые по курсу самого расхода.
// note — подпись для списка расходов категории: комментарий, пробег и литры, название поездки, сумма в валюте.
export function buildGeneralItems({
  carRecords = [], carCategories = [],
  dailyExpenses = [], dailyCategories = [],
  tripExpenses = [], tripCategories = [], trips = [],
}) {
  const nameIn = (categories) => (id) => categories.find((c) => c.id === id)?.name ?? 'Без категории';
  const car = nameIn(carCategories);
  const daily = nameIn(dailyCategories);
  const tripCat = nameIn(tripCategories);
  const join = (...parts) => parts.filter(Boolean).join(' · ');
  const base = (source, id) => ({ source, key: `${source}:${id}`, categoryId: id });
  // Заправки из поездок переходят из «Автомобиля» в «Поездки», поэтому считаются один раз
  const allTripExpenses = [...tripExpenses, ...tripFuelExpenses(carRecords).map((e) => ({ ...e, category_id: 'fuel' }))];
  const tripName = (id) => (id === 'fuel' ? 'Топливо' : tripCat(id));
  return [
    ...carMoneyRecords(carRecords).map((r) => ({
      id: r.id, date: r.date, amount: amountOf(r), ...base('car', r.category_id), categoryName: car(r.category_id),
      note: join(r.comment, r.mileage ? `${num(r.mileage)} км` : '', r.liters ? `${num(r.liters, 2)} л` : ''),
    })),
    ...dailyExpenses.map((e) => ({
      id: e.id, date: e.date, amount: e.amount, ...base('daily', e.category_id), categoryName: daily(e.category_id), note: e.comment ?? '',
    })),
    ...allTripExpenses.map((e) => ({
      id: e.id, date: e.date, amount: e.amount_base, ...base('trips', e.category_id), categoryName: tripName(e.category_id),
      note: join(trips.find((t) => t.id === e.trip_id)?.name, e.comment, e.currency && e.currency !== BASE_CURRENCY ? moneyAuto(e.amount, e.currency) : ''),
    })),
  ];
}

// Расходы одной категории за период для экрана «Расходы категории»: от новых к старым.
// key — ключ строки списка категорий ('daily:20'): так категории с одним названием в разных разделах не смешиваются.
export function categoryEntries(items, key, { from, to }) {
  return items
    .filter((i) => i.key === key && i.date >= from && i.date <= to)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .map((i) => ({ source: i.source, id: i.id, date: i.date, amount: i.amount, note: i.note }));
}

// Сколько дней в периоде (обе границы входят)
const daysBetween = (from, to) => {
  const [y1, m1, d1] = parse(from);
  const [y2, m2, d2] = parse(to);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) + 1;
};

// Итоги за период по источникам: { car, daily, trips, total, count, days, perDay, average }
// perDay — в среднем за день периода, average — средняя сумма одного расхода
export function summarizeGeneral(items, { from, to }) {
  const sums = { car: 0, daily: 0, trips: 0 };
  let count = 0;
  for (const item of items) {
    if (item.date < from || item.date > to) continue;
    sums[item.source] += item.amount;
    count++;
  }
  const car = round2(sums.car);
  const daily = round2(sums.daily);
  const trips = round2(sums.trips);
  const total = round2(car + daily + trips);
  const days = Math.max(1, daysBetween(from, to));
  return { car, daily, trips, total, count, days, perDay: round2(total / days), average: count > 0 ? round2(total / count) : 0 };
}

// Расходы по категориям за период, от большего к меньшему. Категории с одним названием в разных разделах
// («Транспорт», «Прочее») остаются отдельными строками: у каждой подписан раздел.
export function byGeneralCategory(items, { from, to }) {
  const sums = new Map();
  for (const item of items) {
    if (item.date < from || item.date > to) continue;
    const key = `${item.source}:${item.categoryId}`;
    const entry = sums.get(key) ?? { key, name: item.categoryName, source: item.source, sourceLabel: sourceLabel(item.source), sum: 0 };
    entry.sum += item.amount;
    sums.set(key, entry);
  }
  const total = [...sums.values()].reduce((a, e) => a + e.sum, 0);
  return [...sums.values()]
    .map((e) => ({ key: e.key, name: e.name, source: e.source, sourceLabel: e.sourceLabel, amount: round2(e.sum), share: total > 0 ? (e.sum / total) * 100 : 0 }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

// Доли разделов в итоге периода (только те, где есть расходы), от большего к меньшему
export function bySource(summary) {
  return SOURCES
    .map((s) => ({ key: s.key, label: s.label, amount: summary[s.key], share: summary.total > 0 ? (summary[s.key] / summary.total) * 100 : 0 }))
    .filter((s) => s.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

// График одной категории за выбранный период (для экрана «Расходы категории»).
// model — модель аналитики (общая или автомобиля): из неё берутся период, группировка и подписи.
// Месяц: линия нарастающим итогом по дням, этот месяц и прошлый. Год и «всё время»: столбики по месяцам или годам.
export function buildCategoryChart(items, key, model) {
  const own = items.filter((i) => i.key === key);
  if (model.grouping === 'day' && model.compareRange) {
    const [y, m] = parse(model.range.from);
    const d = parse(model.range.to)[2]; // до сегодня или весь месяц
    const [py, pm] = parse(model.compareRange.from);
    return {
      type: 'cumulative',
      currentLabel: model.title,
      previousLabel: model.compareTitle,
      current: cumulativeByDay(own, y, m, d),
      previous: cumulativeByDay(own, py, pm, new Date(py, pm, 0).getDate()),
    };
  }
  // Для 3 и 6 месяцев показываем и месяцы прошлого периода: так видна тенденция
  const trend = (model.kind === 'm3' || model.kind === 'm6') && model.compareRange;
  const ranges = trend ? groupRanges('month', model.compareRange.from, model.range.to) : model.groups;
  const groups = ranges.map((g) => {
    const inGroup = own.filter((i) => i.date >= g.from && i.date <= g.to);
    return { label: g.label, title: g.title, total: round2(inGroup.reduce((sum, i) => sum + i.amount, 0)), count: inGroup.length };
  });
  return {
    type: 'bars',
    unit: model.grouping === 'year' ? 'годам' : 'месяцам',
    labels: groups.map((g) => g.label),
    titles: groups.map((g) => g.title),
    values: groups.map((g) => g.total),
    counts: groups.map((g) => g.count),
  };
}

// ---------- Всё вместе: модель для экрана ----------

// kind  — период ('month' | 'year' | 'lastYear' | 'all'); items — результат buildGeneralItems;
// today — сегодня (ГГГГ-ММ-ДД); month — выбранный месяц ('2026-09') или null;
// only  — показать один раздел ('car' | 'daily' | 'trips'); null — все вместе
export function buildGeneralModel({ kind, items: allItems, today, month = null, only = null }) {
  const items = only ? allItems.filter((i) => i.source === only) : allItems;
  const firstDate = items.reduce((min, i) => (i.date < min ? i.date : min), today);
  const { period, note } = trendPeriod(getPeriod(kind, today, { firstDate, month }), firstDate,
    (p) => summarizeGeneral(items, p).total);

  const current = summarizeGeneral(items, period);
  const previous = period.compare ? summarizeGeneral(items, period.compare) : null;

  let chart;
  let groups = [];
  if (period.grouping === 'day') {
    const [y, m] = parse(period.from);
    const d = parse(period.to)[2]; // сколько дней показываем: до сегодня или весь месяц
    const [py, pm] = parse(period.compare.from);
    chart = {
      type: 'cumulative',
      currentLabel: period.title,
      previousLabel: period.compare.title,
      current: cumulativeByDay(items, y, m, d),
      previous: cumulativeByDay(items, py, pm, new Date(py, pm, 0).getDate()),
    };
  } else {
    groups = groupRanges(period.grouping, period.from, period.to).map((g) => ({ ...g, ...summarizeGeneral(items, g) }));
    chart = {
      type: 'bars',
      labels: groups.map((g) => g.label),
      car: groups.map((g) => g.car),
      daily: groups.map((g) => g.daily),
      trips: groups.map((g) => g.trips),
    };
  }

  let text;
  if (kind === 'all' && items.length === 0) text = 'Данных пока нет';
  else if (kind === 'all') text = `Всё время: ${rangeText(period.from, period.to)}`;
  else text = rangeText(period.from, period.to) + note;

  return {
    kind,
    only,
    range: { from: period.from, to: period.to }, // границы периода: по ним открывается список расходов категории
    compareRange: period.compare ? { from: period.compare.from, to: period.compare.to } : null, // период сравнения (для графика категории)
    grouping: period.grouping,
    title: period.title,
    rangeText: text,
    compareText: period.compare ? `Сравнение: ${rangeText(period.compare.from, period.compare.to)}` : null,
    compareTitle: period.compare ? period.compare.title : null,
    current,
    previous,
    chart,
    groups,
    sources: only ? [] : bySource(current), // у одного раздела разбивки по разделам нет
    categories: byGeneralCategory(items, period),
    isEmpty: current.count === 0 && (!previous || previous.count === 0),
    monthNav: kind === 'month' ? monthNavigation(period.from.slice(0, 7), firstDate.slice(0, 7), today.slice(0, 7), period.title) : null,
  };
}
