// stats-general-view.js — режим «Общие расходы» на вкладке «Статистика»: плитки, графики и списки.
// Данные приходят готовыми из stats-general.js (buildGeneralModel). Общие элементы (плитка, шапка) берём из stats-view.js.
import { BASE_CURRENCY } from './defaults.js';
import { money, num, plural, symbolOf } from './format.js';
import { SOURCES } from './stats-general.js';
import { renderLineChart, renderBarChart, renderLegend } from './charts.js';
import { box, tile, showHint, showInfo, renderStatsHeader } from './stats-view.js';
import { makePressable } from './category-detail-view.js';

const $ = (id) => document.getElementById(id);
const symbol = symbolOf(BASE_CURRENCY);

// Цвета разделов: автомобиль — синий, ежедневные — зелёный, поездки — оранжевый (классы в style.css)
const TONE = { car: 'fuel', daily: 'mileage', trips: 'other' };
const BAR_CLASS = { car: 'bar-src-car', daily: 'bar-src-daily', trips: 'bar-src-trips' };
const SWATCH_CLASS = { car: 'swatch-src-car', daily: 'swatch-src-daily', trips: 'swatch-src-trips' };
const METER_CLASS = { car: 'meter-src-car', daily: 'meter-src-daily', trips: 'meter-src-trips' };

// Как называем раздел в заголовках графиков, когда показан только он
const ONLY_NAME = { car: 'Расходы на автомобиль', daily: 'Ежедневные расходы', trips: 'Расходы на поездки' };
const chartName = (model) => (model.only ? ONLY_NAME[model.only] : 'Все расходы');

// Плитки. Все вместе: всего и по разделам. Один раздел: всего, число расходов, в среднем за день и за расход.
// Нечётное число плиток — последняя на всю ширину
function renderSummary(model) {
  const { current: cur, previous: prev } = model;
  const total = { label: 'Всего', tone: model.only ? TONE[model.only] : 'total', cur: cur.total, prev: prev?.total, fmt: (v) => money(v), kind: 'expense' };
  const defs = model.only
    ? [
      total,
      { label: 'Расходов', tone: 'total', cur: cur.count, prev: prev?.count, fmt: (v) => num(v), kind: 'expense' },
      { label: 'В среднем за день', tone: 'total', cur: cur.perDay, prev: prev?.perDay, fmt: (v) => money(v, 2), kind: 'expense' },
      { label: 'Средний расход', tone: 'total', cur: cur.average, prev: prev?.average, fmt: (v) => money(v, 2), kind: 'expense' },
    ]
    : [
      total,
      ...SOURCES.map((s) => ({ label: s.label, tone: TONE[s.key], cur: cur[s.key], prev: prev?.[s.key], fmt: (v) => money(v), kind: 'expense' })),
    ];
  const lastIsAlone = defs.length % 2 === 1;
  $('gen-summary').replaceChildren(...defs.map((def, i) => tile(def, model, { wide: lastIsAlone && i === defs.length - 1 })));
}

function renderCharts(model) {
  const { chart } = model;
  if (chart.type === 'cumulative') {
    $('gen-chart-title').textContent = `${chartName(model)} нарастающим итогом, ${symbol}`;
    renderLineChart($('gen-chart'), {
      series: [
        { className: 'line-previous', values: chart.previous },
        { className: 'line-current', values: chart.current },
      ],
      pointsCount: Math.max(chart.previous.length, chart.current.length),
      ariaLabel: `${chartName(model)} нарастающим итогом: ${chart.currentLabel} и ${chart.previousLabel}`,
    });
    renderLegend($('gen-legend'), [
      { label: chart.currentLabel, swatch: 'swatch-current' },
      { label: chart.previousLabel, swatch: 'swatch-previous' },
    ]);
    $('gen-chart-info').hidden = true;
    return;
  }

  const unit = model.grouping === 'year' ? 'годам' : 'месяцам';
  $('gen-chart-title').textContent = `${chartName(model)} по ${unit}, ${symbol}`;
  const groups = model.groups; // столбики идут в том же порядке, что и группы
  showHint('gen-chart-info');
  const shown = model.only ? SOURCES.filter((s) => s.key === model.only) : SOURCES; // столбик из одного цвета, если раздел один
  renderBarChart($('gen-chart'), {
    labels: chart.labels,
    stacks: shown.map((s) => ({ className: BAR_CLASS[s.key], values: chart[s.key] })),
    ariaLabel: model.only ? `${chartName(model)} по ${unit}` : `Все расходы по ${unit}: автомобиль, ежедневные и поездки`,
    slotLabels: groups.map((g) => `${g.title}: всего ${money(g.total)}`),
    onSelect: (i) => showInfo('gen-chart-info', groups[i].title, [
      ...(model.only
        ? [{ label: 'Расходов', value: num(groups[i].count) }]
        : SOURCES.map((s) => ({ label: s.label, value: money(groups[i][s.key]) }))),
      { label: 'Всего', value: money(groups[i].total), strong: true },
    ]),
  });
  renderLegend($('gen-legend'), shown.map((s) => ({ label: s.label, swatch: SWATCH_CLASS[s.key] })));
}

// Строка со шкалой: название, доля полоской, сумма и процент справа
function meterRow({ title, sub, source, amount, share, onSelect }) {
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
  if (onSelect) makePressable(li, onSelect); // строку категории можно нажать: откроются её расходы за период
  return li;
}

function renderSources(model) {
  $('gen-sources-block').hidden = Boolean(model.only);
  $('gen-sources').replaceChildren(
    ...model.sources.map((s) => meterRow({ title: s.label, sub: `${num(Math.round(s.share))}%`, source: s.key, amount: s.amount, share: s.share })),
  );
}

function renderCategories(model, { onSelectCategory }) {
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
    const share = `${num(Math.round(c.share))}%`;
    list.append(meterRow({
      title: c.name, sub: model.only ? share : `${share} · ${c.sourceLabel}`, source: c.source, amount: c.amount, share: c.share,
      onSelect: () => onSelectCategory(c),
    }));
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
    const detail = model.only
      ? `${g.count} ${plural(g.count, ['расход', 'расхода', 'расходов'])}`
      : SOURCES.filter((s) => g[s.key] > 0).map((s) => `${s.label} ${money(g[s.key])}`).join(' · ');
    left.append(box('title', g.title), box('sub', detail));
    const right = box('right');
    right.append(box('title', money(g.total)));
    li.append(left, right);
    list.append(li);
  }
}

export function renderGeneralView(model, { onSelectCategory = () => {} } = {}) {
  renderStatsHeader(model);
  renderSummary(model);
  $('gen-empty').hidden = !model.isEmpty;
  $('gen-details').hidden = model.isEmpty;
  if (model.isEmpty) return;
  renderCharts(model);
  renderSources(model);
  renderCategories(model, { onSelectCategory });
  renderGroups(model);
}
