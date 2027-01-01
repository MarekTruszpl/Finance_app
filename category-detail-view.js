// category-detail-view.js — экран «Расходы категории»: список записей одной категории за выбранный период.
// Открывается нажатием на строку категории в «Аналитике». Данные приходят готовыми из stats.js / stats-general.js.
import { money, moneyAuto, formatDate, plural, num, symbolOf } from './format.js';
import { percentChange } from './stats.js';
import { BASE_CURRENCY } from './defaults.js';
import { renderLineChart, renderBarChart, renderLegend } from './charts.js';
import { showHint, showInfo, makePressable } from './stats-view.js';

const $ = (id) => document.getElementById(id);

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// Цвет столбиков зависит от раздела: автомобиль — синий, ежедневные — зелёный, поездки — оранжевый (как в аналитике)
const BAR_CLASS = { car: 'bar-src-car', daily: 'bar-src-daily', trips: 'bar-src-trips' };
const SWATCH_CLASS = { car: 'swatch-src-car', daily: 'swatch-src-daily', trips: 'swatch-src-trips' };

// chart — результат buildCategoryChart или null; section — раздел категории ('car' | 'daily' | 'trips')
function renderCategoryChart(chart, section, name) {
  const symbol = symbolOf(BASE_CURRENCY);
  const hasData = chart && (chart.type === 'cumulative'
    ? chart.current.some((v) => v > 0) || chart.previous.some((v) => v > 0)
    : chart.values.some((v) => v > 0));
  $('cd-chart-block').hidden = !hasData;
  if (!hasData) return;

  if (chart.type === 'cumulative') {
    $('cd-chart-title').textContent = `${name}: нарастающим итогом, ${symbol}`;
    renderLineChart($('cd-chart'), {
      series: [
        { className: 'line-previous', values: chart.previous },
        { className: 'line-current', values: chart.current },
      ],
      pointsCount: Math.max(chart.previous.length, chart.current.length),
      ariaLabel: `${name}, нарастающим итогом: ${chart.currentLabel} и ${chart.previousLabel}`,
    });
    renderLegend($('cd-legend'), [
      { label: chart.currentLabel, swatch: 'swatch-current' },
      { label: chart.previousLabel, swatch: 'swatch-previous' },
    ]);
    $('cd-chart-info').hidden = true;
    return;
  }

  $('cd-chart-title').textContent = `${name}: по ${chart.unit}, ${symbol}`;
  showHint('cd-chart-info');
  renderBarChart($('cd-chart'), {
    labels: chart.labels,
    stacks: [{ className: BAR_CLASS[section] ?? 'bar-src-car', values: chart.values }],
    ariaLabel: `${name} по ${chart.unit}`,
    slotLabels: chart.titles.map((t, i) => `${t}: ${money(chart.values[i])}`),
    onSelect: (i) => showInfo('cd-chart-info', chart.titles[i], [
      { label: 'Расходов', value: num(chart.counts[i]) },
      { label: 'Всего', value: money(chart.values[i]), strong: true },
    ]),
  });
  renderLegend($('cd-legend'), [{ label: name, swatch: SWATCH_CLASS[section] ?? 'swatch-src-car' }]);
}

// title — название категории; source — раздел (пусто, если он и так понятен); rangeText — период;
// entries — [{ source, id, date, amount, note }], уже от новых к старым;
// chart / section — график категории за период и её раздел; onSelectEntry — нажатие на расход (открывается на изменение)
export function renderCategoryDetail({ title, source = '', rangeText, entries, chart = null, previous = null, compareTitle = '', section = 'car', onSelectEntry = () => {} }) {
  renderCategoryChart(chart, section, title);
  const total = Math.round(entries.reduce((sum, e) => sum + e.amount, 0) * 100) / 100;
  $('category-title').textContent = title;
  $('cd-total').textContent = moneyAuto(total);
  // Сравнение с прошлым периодом; без него (нет данных или «Всё время») строка скрыта
  const line = $('cd-compare');
  line.hidden = previous === null;
  if (previous !== null) {
    const change = percentChange(total, previous);
    const mark = change === null ? '' : ` · ${change > 0 ? '▲ +' : change < 0 ? '▼ ' : ''}${Math.round(change)}%`;
    line.textContent = `${compareTitle}: ${moneyAuto(previous)}${mark}`;
    line.className = `daily-sub ${change > 0 ? 'cd-up' : change < 0 ? 'cd-down' : ''}`;
  }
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
