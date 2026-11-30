// stats-general-view.js — режим «Общие расходы» на вкладке «Статистика»: плитки, графики и списки.
// Данные приходят готовыми из stats-general.js (buildGeneralModel). Общие элементы (плитка, шапка) берём из stats-view.js.
import { BASE_CURRENCY } from './defaults.js';
import { money, num, symbolOf } from './format.js';
import { SOURCES } from './stats-general.js';
import { renderLineChart, renderBarChart, renderLegend } from './charts.js';
import { box, tile, showHint, showInfo, renderStatsHeader } from './stats-view.js';

const $ = (id) => document.getElementById(id);
const symbol = symbolOf(BASE_CURRENCY);

// Цвета разделов: автомобиль — синий, ежедневные — зелёный, поездки — оранжевый (классы в style.css)
const TONE = { car: 'fuel', daily: 'mileage', trips: 'other' };
const BAR_CLASS = { car: 'bar-src-car', daily: 'bar-src-daily', trips: 'bar-src-trips' };
const SWATCH_CLASS = { car: 'swatch-src-car', daily: 'swatch-src-daily', trips: 'swatch-src-trips' };
const METER_CLASS = { car: 'meter-src-car', daily: 'meter-src-daily', trips: 'meter-src-trips' };

// Плитки: всего и по разделам. Нечётное число плиток — последняя на всю ширину
function renderSummary(model) {
  const { current: cur, previous: prev } = model;
  const defs = [
    { label: 'Всего', tone: 'total', cur: cur.total, prev: prev?.total, fmt: (v) => money(v), kind: 'expense' },
    ...SOURCES.map((s) => ({ label: s.label, tone: TONE[s.key], cur: cur[s.key], prev: prev?.[s.key], fmt: (v) => money(v), kind: 'expense' })),
  ];
  const lastIsAlone = defs.length % 2 === 1;
  $('gen-summary').replaceChildren(...defs.map((def, i) => tile(def, model, { wide: lastIsAlone && i === defs.length - 1 })));
}

function renderCharts(model) {
  const { chart } = model;
  if (chart.type === 'cumulative') {
    $('gen-chart-title').textContent = `Все расходы нарастающим итогом, ${symbol}`;
    renderLineChart($('gen-chart'), {
      series: [
        { className: 'line-previous', values: chart.previous },
        { className: 'line-current', values: chart.current },
      ],
      pointsCount: Math.max(chart.previous.length, chart.current.length),
      ariaLabel: `Все расходы нарастающим итогом: ${chart.currentLabel} и ${chart.previousLabel}`,
    });
    renderLegend($('gen-legend'), [
      { label: chart.currentLabel, swatch: 'swatch-current' },
      { label: chart.previousLabel, swatch: 'swatch-previous' },
    ]);
    $('gen-chart-info').hidden = true;
    return;
  }

  const unit = model.grouping === 'year' ? 'годам' : 'месяцам';
  $('gen-chart-title').textContent = `Все расходы по ${unit}, ${symbol}`;
  const groups = model.groups; // столбики идут в том же порядке, что и группы
  showHint('gen-chart-info');
  renderBarChart($('gen-chart'), {
    labels: chart.labels,
    stacks: SOURCES.map((s) => ({ className: BAR_CLASS[s.key], values: chart[s.key] })),
    ariaLabel: `Все расходы по ${unit}: автомобиль, ежедневные и поездки`,
    slotLabels: groups.map((g) => `${g.title}: всего ${money(g.total)}`),
    onSelect: (i) => showInfo('gen-chart-info', groups[i].title, [
      ...SOURCES.map((s) => ({ label: s.label, value: money(groups[i][s.key]) })),
      { label: 'Всего', value: money(groups[i].total), strong: true },
    ]),
  });
  renderLegend($('gen-legend'), SOURCES.map((s) => ({ label: s.label, swatch: SWATCH_CLASS[s.key] })));
}

// Строка со шкалой: название, доля полоской, сумма и процент справа
function meterRow({ title, sub, source, amount, share }) {
  const li = document.createElement('li');
  const left = box('stat-cat-left');
  left.append(box('title', title));
  const meter = box('meter');
  const fill = document.createElement('span');
  fill.className = `meter-fill ${METER_CLASS[source]}`;
  fill.style.width = `${Math.max(2, Math.round(share))}%`;
  meter.append(fill);
  left.append(meter);
  const right = box('right');
  right.append(box('title', money(amount)), box('sub', sub));
  li.append(left, right);
  return li;
}

function renderSources(model) {
  $('gen-sources').replaceChildren(
    ...model.sources.map((s) => meterRow({ title: s.label, sub: `${num(Math.round(s.share))}%`, source: s.key, amount: s.amount, share: s.share })),
  );
}

function renderCategories(model) {
  const list = $('gen-categories');
  list.replaceChildren();
  if (model.categories.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Расходов за период нет.';
    list.append(li);
    return;
  }
  for (const c of model.categories) {
    list.append(meterRow({ title: c.name, sub: `${num(Math.round(c.share))}% · ${c.sourceLabel}`, source: c.source, amount: c.amount, share: c.share }));
  }
}

function renderGroups(model) {
  const visible = model.groups.filter((g) => g.total > 0);
  $('gen-groups-block').hidden = visible.length === 0;
  $('gen-groups-title').textContent = model.grouping === 'year' ? 'По годам' : 'По месяцам';
  const list = $('gen-groups');
  list.replaceChildren();
  for (const g of [...visible].reverse()) { // новые сверху
    const li = document.createElement('li');
    const left = box('');
    left.append(box('title', g.title), box('sub', SOURCES.filter((s) => g[s.key] > 0).map((s) => `${s.label} ${money(g[s.key])}`).join(' · ')));
    const right = box('right');
    right.append(box('title', money(g.total)));
    li.append(left, right);
    list.append(li);
  }
}

export function renderGeneralView(model) {
  renderStatsHeader(model);
  renderSummary(model);
  $('gen-empty').hidden = !model.isEmpty;
  $('gen-details').hidden = model.isEmpty;
  if (model.isEmpty) return;
  renderCharts(model);
  renderSources(model);
  renderCategories(model);
  renderGroups(model);
}
