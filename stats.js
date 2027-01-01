// stats.js — подсчёты для вкладки "Статистика".
// Только данные на входе и результат на выходе: без экрана и без базы, поэтому всё проверяется тестами.
import { num } from './format.js';
import { isTripFuel, carMoneyRecords } from './trip-fuel.js';

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

const pad2 = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
const parse = (isoDate) => isoDate.split('-').map(Number); // '2026-10-15' -> [2026, 10, 15]
const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
const round2 = (n) => Math.round(n * 100) / 100;
export const amountOf = (r) => r.amount_base ?? r.amount; // сумма в базовой валюте (zł)

// ---------- Мелкие помощники ----------

// На сколько процентов cur отличается от prev. Если раньше было 0, процент не имеет смысла: null.
export function percentChange(cur, prev) {
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

// Красивые деления оси: для максимума 870 даст { max: 1000, step: 250 }
export function niceScale(maxValue, tickCount = 4) {
  if (!(maxValue > 0)) return { max: tickCount, step: 1 };
  const rough = maxValue / tickCount;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const frac = rough / pow;
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
  const step = nice * pow;
  return { max: step * Math.ceil(maxValue / step - 1e-9), step };
}

// Текст периода: "1–15 октября 2026"
export function rangeText(from, to) {
  const [y1, m1, d1] = parse(from);
  const [y2, m2, d2] = parse(to);
  if (y1 === y2 && m1 === m2) {
    return d1 === d2 ? `${d1} ${MONTHS_GEN[m1 - 1]} ${y1}` : `${d1}–${d2} ${MONTHS_GEN[m1 - 1]} ${y1}`;
  }
  if (y1 === y2) return `${d1} ${MONTHS_GEN[m1 - 1]} – ${d2} ${MONTHS_GEN[m2 - 1]} ${y1}`;
  return `${d1} ${MONTHS_GEN[m1 - 1]} ${y1} – ${d2} ${MONTHS_GEN[m2 - 1]} ${y2}`;
}

// ---------- Периоды ----------

// kind: 'month' | 'year' | 'lastYear' | 'all'; todayIso — сегодняшняя дата ГГГГ-ММ-ДД.
// Для 'month' и 'year' сравнение берётся за ТОТ ЖЕ отрезок прошлого периода:
// если сегодня 15-е, то с 1 по 15 число прошлого месяца.
// Для 'month' можно указать month ('2026-09') — тогда берётся этот месяц целиком,
// а сравнение идёт с предыдущим месяцем целиком. Будущие месяцы заменяются текущим.
export function getPeriod(kind, todayIso, { firstDate = todayIso, month = null } = {}) {
  const [y, m, d] = parse(todayIso);

  if (kind === 'month') {
    let [sy, sm] = /^\d{4}-\d{2}$/.test(month ?? '') ? parse(`${month}-01`) : [y, m];
    if (sy * 12 + sm > y * 12 + m) [sy, sm] = [y, m]; // будущий месяц -> текущий
    const isCurrent = sy === y && sm === m;
    const py = sm === 1 ? sy - 1 : sy;
    const pm = sm === 1 ? 12 : sm - 1;
    // Текущий месяц сравниваем с тем же отрезком прошлого (31 марта -> 28 февраля),
    // прошедший месяц — с предыдущим целиком
    const prevTo = isCurrent ? Math.min(d, daysInMonth(py, pm)) : daysInMonth(py, pm);
    return {
      kind, grouping: 'day',
      from: iso(sy, sm, 1),
      to: isCurrent ? todayIso : iso(sy, sm, daysInMonth(sy, sm)),
      title: `${MONTHS[sm - 1]} ${sy}`,
      compare: { from: iso(py, pm, 1), to: iso(py, pm, prevTo), title: `${MONTHS[pm - 1]} ${py}` },
    };
  }
  if (kind === 'm3' || kind === 'm6') {
    // Последние n месяцев по сегодня против такого же отрезка прямо перед ними
    const n = kind === 'm3' ? 3 : 6;
    const at = (shift) => { const t = y * 12 + (m - 1) + shift; return [Math.floor(t / 12), (t % 12) + 1]; };
    const [sy, sm] = at(1 - n);
    const [py, pm] = at(1 - 2 * n);
    const [ey, em] = at(-n);
    return {
      kind, grouping: 'month', from: iso(sy, sm, 1), to: todayIso, title: n === 3 ? '3 месяца' : '6 месяцев',
      compare: { from: iso(py, pm, 1), to: iso(ey, em, Math.min(d, daysInMonth(ey, em))), title: `Пред. ${n} мес.` },
    };
  }
  if (kind === 'year') {
    const prevTo = Math.min(d, daysInMonth(y - 1, m)); // 29 февраля -> 28 февраля
    return {
      kind, grouping: 'month', from: iso(y, 1, 1), to: todayIso, title: `${y}`,
      compare: { from: iso(y - 1, 1, 1), to: iso(y - 1, m, prevTo), title: `${y - 1}` },
    };
  }
  if (kind === 'lastYear') {
    return { kind, grouping: 'month', from: iso(y - 1, 1, 1), to: iso(y - 1, 12, 31), title: `${y - 1}`, compare: null };
  }
  // Всё время: по месяцам, а если данных больше двух лет — по годам
  const [fy, fm] = parse(firstDate);
  const months = (y - fy) * 12 + (m - fm) + 1;
  return { kind: 'all', grouping: months <= 24 ? 'month' : 'year', from: firstDate, to: todayIso, title: 'Всё время', compare: null };
}

// Разбивает период на месяцы или годы (для столбиков и списка)
// Для «3» и «6 месяцев»: сравнение только с полной историей и средний расход в месяц
export function trendPeriod(period, firstDate, total) {
  if (period.kind !== 'm3' && period.kind !== 'm6') return { period, note: '' };
  const days = (Date.parse(period.to) - Date.parse(period.from)) / 86400000 + 1;
  const note = ` · в среднем ${Math.round(total(period) / (days / 30.44))} zł в месяц`;
  if (firstDate <= period.compare.from) return { period, note };
  const since = firstDate.split('-').reverse().join('.');
  return { period: { ...period, compare: null }, note: `${note} · мало данных для сравнения (записи с ${since})` };
}

export function groupRanges(grouping, from, to) {
  const [y1, m1] = parse(from);
  const [y2, m2] = parse(to);
  const out = [];

  if (grouping === 'year') {
    for (let y = y1; y <= y2; y++) {
      out.push({ key: `${y}`, label: `${y}`, title: `${y}`, from: y === y1 ? from : iso(y, 1, 1), to: y === y2 ? to : iso(y, 12, 31) });
    }
    return out;
  }

  const multiYear = y1 !== y2;
  let y = y1;
  let m = m1;
  while (y < y2 || (y === y2 && m <= m2)) {
    const start = iso(y, m, 1);
    const end = iso(y, m, daysInMonth(y, m));
    out.push({
      key: `${y}-${pad2(m)}`,
      label: multiYear ? `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}` : MONTHS_SHORT[m - 1],
      title: `${MONTHS[m - 1]} ${y}`,
      from: start < from ? from : start,
      to: end > to ? to : end,
    });
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

// ---------- Показатели ----------

// Показания одометра на конец дня. Между двумя записями пробег делится поровну по дням.
// sorted — записи по возрастанию даты. До первой и после последней записи пробег не додумываем.
function odometerAt(sorted, day) {
  let prev = null;
  let next = null;
  for (const r of sorted) {
    if (r.date <= day) prev = prev && prev.mileage > r.mileage ? prev : r;
    else { next = r; break; }
  }
  if (!prev) return sorted[0].mileage;
  if (!next) return prev.mileage;
  const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
  // округляем на каждой границе: так сумма соседних месяцев сходится до километра
  return Math.round(prev.mileage + (next.mileage - prev.mileage) * (days(prev.date, day) / days(prev.date, next.date)));
}

// Пробег за период = одометр на конец периода минус одометр накануне его начала
export function getMileageDriven(records, from, to) {
  if (records.length === 0) return 0;
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date) || a.mileage - b.mileage);
  const eve = new Date(Date.parse(from) - 86400000);
  const before = Number.isNaN(eve.getTime()) ? '' : eve.toISOString().slice(0, 10);
  return Math.max(0, odometerAt(sorted, to) - odometerAt(sorted, before));
}

// Расход л/100 км: литры, залитые после начальной заправки, на пройденные между заправками километры.
// Начальная — последняя заправка до периода (или первая в нём). Точность зависит от того, до полного ли бака заправляли.
export function fuelConsumption(records, kindById, { from, to }) {
  const fills = records.filter((r) => kindById[r.category_id] === 'fuel' && r.liters > 0).sort((a, b) => a.mileage - b.mileage);
  const inside = fills.filter((r) => r.date >= from && r.date <= to);
  const start = fills.filter((r) => r.date < from).pop() ?? inside[0];
  const used = inside.filter((r) => r !== start);
  if (used.length === 0) return null;
  const km = used[used.length - 1].mileage - start.mileage;
  return km > 0 ? (used.reduce((sum, r) => sum + r.liters, 0) / km) * 100 : null;
}

const tripFuelTotal = (records, from, to) => records
  .filter((r) => isTripFuel(r) && r.date >= from && r.date <= to)
  .reduce((sum, r) => sum + amountOf(r), 0);

// Расходы и пробег за период: топливо, всё остальное, итого и стоимость 1000 км БЕЗ топлива
// (расходы на сервис и прочее ÷ пробег × 1000).
// kindById — { id категории: 'fuel' | 'regular' }
export function summarize(records, kindById, { from, to }) {
  let fuel = 0;
  let other = 0;
  let count = 0;
  for (const r of records) {
    if (r.date < from || r.date > to || isTripFuel(r)) continue; // топливо поездки — расход поездки (пробег считается ниже по всем записям)
    count++;
    if (kindById[r.category_id] === 'fuel') fuel += amountOf(r);
    else other += amountOf(r);
  }
  fuel = round2(fuel);
  other = round2(other);
  const total = round2(fuel + other);
  const mileage = getMileageDriven(records, from, to);
  return { fuel, other, total, mileage, costPer1000: mileage > 0 ? (other / mileage) * 1000 : null,
    tripFuel: tripFuelTotal(records, from, to), // в total и топливо не входит
    // Полная стоимость: вместе с топливом из поездок, потому что их километры тоже в пробеге
    costAllPer1000: mileage > 0 ? ((total + tripFuelTotal(records, from, to)) / mileage) * 1000 : null,
    consumption: fuelConsumption(records, kindById, { from, to }), count };
}

// Расходы нарастающим итогом по дням месяца: [день 1, день 1+2, ...] до lastDay включительно
export function cumulativeByDay(records, year, month, lastDay) {
  const prefix = `${year}-${pad2(month)}-`;
  const daily = new Array(lastDay).fill(0);
  for (const r of records) {
    if (!r.date.startsWith(prefix)) continue;
    const day = Number(r.date.slice(8, 10));
    if (day <= lastDay) daily[day - 1] += amountOf(r);
  }
  let sum = 0;
  return daily.map((v) => { sum = round2(sum + v); return sum; });
}

// Расходы по категориям за период, от большего к меньшему, с долей в процентах
export function byCategory(records, categories, { from, to }) {
  const info = new Map(categories.map((c) => [c.id, c]));
  const sums = new Map();
  for (const r of records) {
    if (r.date < from || r.date > to) continue;
    sums.set(r.category_id, (sums.get(r.category_id) ?? 0) + amountOf(r));
  }
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  return [...sums.entries()]
    .map(([id, amount]) => ({
      id,
      name: info.get(id)?.name ?? 'Без категории',
      kind: info.get(id)?.kind ?? 'regular',
      amount: round2(amount),
      share: total > 0 ? (amount / total) * 100 : 0,
    }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

// Записи одной категории за период для экрана «Расходы категории»: от новых к старым.
// note — всё, что видно в журнале кроме суммы: комментарий, пробег, литры.
export function categoryRecords(records, categoryId, { from, to }) {
  return records
    .filter((r) => r.category_id === categoryId && !isTripFuel(r) && r.date >= from && r.date <= to)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .map((r) => ({
      source: 'car',
      id: r.id,
      date: r.date,
      amount: amountOf(r),
      note: [r.comment, r.mileage ? `${num(r.mileage)} км` : '', r.liters ? `${num(r.liters, 2)} л` : ''].filter(Boolean).join(' · '),
    }));
}

// ---------- Всё вместе: модель для экрана ----------

// kind       — выбранный период ('month' | 'year' | 'lastYear' | 'all')
// records    — записи раздела; categories — категории раздела; today — сегодня (ГГГГ-ММ-ДД)
export function buildStatsModel({ kind, records, categories, today, month = null }) {
  const kindById = Object.fromEntries(categories.map((c) => [c.id, c.kind]));
  const firstDate = records.reduce((min, r) => (r.date < min ? r.date : min), today);
  const { period, note } = trendPeriod(getPeriod(kind, today, { firstDate, month }), firstDate,
    (p) => summarize(records, kindById, p).total);

  const current = summarize(records, kindById, period);
  const previous = period.compare ? summarize(records, kindById, period.compare) : null;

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
      current: cumulativeByDay(carMoneyRecords(records), y, m, d),
      previous: cumulativeByDay(carMoneyRecords(records), py, pm, daysInMonth(py, pm)),
    };
  } else {
    groups = groupRanges(period.grouping, period.from, period.to).map((g) => ({
      ...g,
      ...summarize(records, kindById, g),
    }));
    chart = {
      type: 'bars',
      labels: groups.map((g) => g.label),
      fuel: groups.map((g) => g.fuel),
      other: groups.map((g) => g.other),
      mileage: groups.map((g) => g.mileage),
    };
  }

  let text;
  if (kind === 'all' && records.length === 0) text = 'Данных пока нет';
  else if (kind === 'all') text = `Всё время: ${rangeText(period.from, period.to)}`;
  else text = rangeText(period.from, period.to) + note;

  return {
    kind,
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
    categories: byCategory(carMoneyRecords(records), categories, period),
    isEmpty: current.count === 0 && (!previous || previous.count === 0),
    // Стрелки выбора месяца (только для периода "месяц")
    monthNav: kind === 'month' ? monthNavigation(period.from.slice(0, 7), firstDate.slice(0, 7), today.slice(0, 7), period.title) : null,
  };
}

// Сдвиг месяца: shiftMonth('2026-01', -1) -> '2025-12'
export function shiftMonth(key, delta) {
  const [y, m] = parse(`${key}-01`);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${pad2((index % 12) + 1)}`;
}

export function monthNavigation(selected, firstMonth, currentMonth, title) {
  return {
    title,
    canPrev: selected > firstMonth, // раньше первой записи листать незачем
    canNext: selected < currentMonth,
    prevMonth: shiftMonth(selected, -1),
    nextMonth: shiftMonth(selected, 1),
  };
}

// ---------- Журнал по категориям (всё, кроме топлива) ----------

// Что можно выбрать в списке: "Все" (по умолчанию), "Топливо", "Все, кроме топлива" и каждая категория отдельно.
// Скрытая категория показывается, только если у неё есть записи.
// Категории топлива отдельными пунктами не дублируем: для них есть "Топливо" (кроме случая, когда их несколько).
export function getHistoryOptions(categories, records) {
  const used = new Set(records.map((r) => r.category_id));
  const shown = categories.filter((c) => !c.archived || used.has(c.id));
  const fuelCount = shown.filter((c) => c.kind === 'fuel').length;
  const options = [
    { value: 'all', label: 'Все' },
    { value: 'fuel', label: 'Топливо' },
    { value: 'nonfuel', label: 'Все, кроме топлива' },
  ];
  for (const c of shown) {
    if (c.kind === 'fuel' && fuelCount < 2) continue;
    options.push({ value: String(c.id), label: c.archived ? `${c.name} (скрыта)` : c.name });
  }
  return options;
}

// selection — 'all' | 'fuel' | 'nonfuel' | id категории (строкой).
// Порядок: сверху свежие записи, ниже старые.
export function buildHistory({ records, categories, selection }) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const isFuel = (r) => byId.get(r.category_id)?.kind === 'fuel';
  const mode = selection == null ? 'all' : selection;
  const wanted = {
    all: () => true,
    fuel: isFuel,
    nonfuel: (r) => !isFuel(r),
  }[mode] ?? ((r) => r.category_id === Number(mode));

  const picked = records
    .filter(wanted)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id); // новые сверху; при одной дате выше внесённая позже

  return {
    count: picked.length,
    total: round2(picked.reduce((sum, r) => sum + amountOf(r), 0)),
    showCategory: mode === 'all' || mode === 'nonfuel', // в общих списках подписываем категорию у каждой записи
    items: picked.map((r) => ({
      id: r.id,
      date: r.date,
      mileage: r.mileage,
      amount: r.amount,
      currency: r.currency,
      comment: r.comment ?? '',
      liters: r.liters ?? null,
      categoryName: byId.get(r.category_id)?.name ?? 'Без категории',
      kind: byId.get(r.category_id)?.kind ?? 'regular', // 'fuel' или 'regular': по нему выбирается иконка
      record: r,
    })),
  };
}
