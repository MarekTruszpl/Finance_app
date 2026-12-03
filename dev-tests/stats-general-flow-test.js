// Вид «Общие расходы» на вкладке «Статистика»: подставной DOM, настоящие stats-general / stats-general-view / stats-view / charts
let failed = 0, total = 0;
const ok = (c, m) => { total++; if (!c) { failed++; console.log('ПРОВАЛ:', m); } };

class El {
  constructor(id, tag) {
    this.id = id; this.tag = tag; this.hidden = false; this.value = ''; this.disabled = false; this.attrs = {}; this.cls = new Set();
    this.listeners = {}; this.style = {}; this.dataset = {}; this.children = []; this._text = ''; this.className = '';
    const self = this;
    this.classList = { add: (...c) => c.forEach((x) => self.cls.add(x)), remove: (...c) => c.forEach((x) => self.cls.delete(x)), contains: (c) => self.cls.has(c), toggle(c, on) { on ? self.cls.add(c) : self.cls.delete(c); } };
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return [this._text, ...this.children.map((c) => c.textContent)].filter((t) => t !== '').join(' '); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  fire(t) { (this.listeners[t] ?? []).forEach((f) => f({ target: this, key: '', preventDefault() {} })); }
  append(...n) { this.children.push(...n); }
  replaceChildren(...n) { this.children = n; this._text = ''; }
  find(pred) { return this.children.flatMap((c) => [c, ...c.find(pred)]).filter(pred); }
}
const els = {};
const getEl = (id) => (els[id] ??= new El(id));
globalThis.document = {
  getElementById: getEl,
  createElement: (tag) => new El(null, tag),
  createElementNS: (ns, tag) => new El(null, tag),
};

const { buildGeneralItems, buildGeneralModel } = await import('./stats-general.js');
const { setStatsScope, onStatsScopeChange } = await import('./stats-view.js');
const { renderGeneralView } = await import('./stats-general-view.js');
const $ = getEl;
const today = '2026-11-29';

const items = buildGeneralItems({
  carRecords: [{ id: 1, date: '2026-11-05', category_id: 1, amount: 300 }, { id: 2, date: '2026-10-10', category_id: 2, amount: 200 }],
  carCategories: [{ id: 1, name: 'Топливо' }, { id: 2, name: 'Ремонт' }],
  dailyExpenses: [{ id: 1, date: '2026-11-10', category_id: 20, amount: 100.5 }, { id: 2, date: '2026-10-20', category_id: 20, amount: 50 }],
  dailyCategories: [{ id: 20, name: 'Продукты' }],
  tripExpenses: [{ id: 1, date: '2026-11-15', category_id: 30, amount: 100, amount_base: 400 }, { id: 2, date: '2026-09-01', category_id: 30, amount: 999, amount_base: 999 }],
  tripCategories: [{ id: 30, name: 'Жильё' }],
});

// 1. Переключатель режима
let picked = null;
onStatsScopeChange((scope) => { picked = scope; });
for (const scope of ['all', 'car', 'trips', 'daily']) {
  $('scope-' + scope).fire('click');
  ok(picked === scope, `кнопка «${scope}» сообщает свой режим`);
}
const pressedNow = () => ['all', 'car', 'trips', 'daily'].filter((s) => $('scope-' + s).attrs['aria-pressed'] === 'true').join();
for (const scope of ['all', 'trips', 'daily']) {
  setStatsScope(scope);
  ok($('stats-car').hidden === true && $('stats-general').hidden === false && pressedNow() === scope, `режим «${scope}»: общий экран, нажата одна кнопка`);
}
setStatsScope('car');
ok($('stats-car').hidden === false && $('stats-general').hidden === true && pressedNow() === 'car', 'режим «Авто»: свой экран');

// 2. Месяц
renderGeneralView(buildGeneralModel({ kind: 'month', items, today }));
ok($('gen-summary').children.length === 4, 'четыре плитки: всего и три раздела');
ok($('gen-summary').textContent.includes('Всего') && $('gen-summary').textContent.includes('801') && $('gen-summary').textContent.includes('Поездки'), 'в плитках итог и разделы: ' + $('gen-summary').textContent);
ok($('gen-summary').textContent.includes('Октябрь 2026'), 'плитки сравнивают с прошлым месяцем');
ok($('month-nav').hidden === false && $('month-nav-title').textContent === 'Ноябрь 2026' && $('month-next').disabled === true && $('month-prev').disabled === false, 'стрелки месяца общие и настроены');
ok($('stats-range').textContent.includes('Сравнение'), 'строка периода с сравнением');
ok($('gen-chart-title').textContent.includes('нарастающим'), 'в месяце — линия нарастающим итогом');
const svg = $('gen-chart').children[0];
ok(svg && svg.tag === 'svg' && svg.find((n) => n.tag === 'polyline').length === 2, 'на графике две линии (этот и прошлый месяц)');
ok($('gen-legend').children.length === 2 && $('gen-chart-info').hidden === true, 'легенда из двух линий, подробностей нет');
ok($('gen-sources').children.length === 3 && $('gen-sources').children[0].textContent.includes('Поездки'), 'по разделам: три строки, большая сумма сверху');
ok($('gen-categories').children.length === 3 && $('gen-categories').children[0].textContent.includes('Жильё') && $('gen-categories').children[0].textContent.includes('Поездки'), 'по категориям: раздел подписан');
ok($('gen-groups-block').hidden === true, 'в месяце списка по месяцам нет (группировка по дням)');
ok($('gen-details').hidden === false && $('gen-empty').hidden === true, 'подробности видны');

// 3. Год: столбики из трёх разделов
renderGeneralView(buildGeneralModel({ kind: 'year', items, today }));
ok($('month-nav').hidden === true, 'для года стрелок месяца нет');
ok($('gen-chart-title').textContent.includes('по месяцам'), 'в году — столбики по месяцам');
const bars = $('gen-chart').children[0].find((n) => n.tag === 'rect' && n.attrs.class?.startsWith('bar-src-'));
ok(bars.length >= 5 && ['bar-src-car', 'bar-src-daily', 'bar-src-trips'].every((c) => bars.some((b) => b.attrs.class === c)), 'столбики трёх цветов: ' + bars.length);
ok($('gen-legend').children.length === 3, 'легенда из трёх разделов');
ok($('gen-chart-info').hidden === false && $('gen-chart-info').textContent.includes('Нажмите'), 'подсказка «Нажмите на столбец»');
const hits = $('gen-chart').children[0].find((n) => n.attrs.class === 'bar-hit');
ok(hits.length === 11, 'нажимаемая колонка на каждый месяц: ' + hits.length);
hits[10].fire('click'); // ноябрь
ok($('gen-chart-info').textContent.includes('Ноябрь 2026') && $('gen-chart-info').textContent.includes('Поездки') && $('gen-chart-info').textContent.includes('801'), 'по нажатию — подробности месяца: ' + $('gen-chart-info').textContent);
ok($('gen-groups-block').hidden === false && $('gen-groups-title').textContent === 'По месяцам' && $('gen-groups').children.length === 3, 'список по месяцам: три месяца с расходами');
ok($('gen-groups').children[0].textContent.includes('Ноябрь 2026'), 'новые месяцы сверху');

// 3a. Один раздел: поездки и расходы
const dailyItems = items.concat(buildGeneralItems({
  dailyExpenses: [{ id: 3, date: '2026-11-20', category_id: 20, amount: 20 }], dailyCategories: [{ id: 20, name: 'Продукты' }],
}));
renderGeneralView(buildGeneralModel({ kind: 'month', items: dailyItems, today, only: 'trips' }));
ok($('gen-summary').children.length === 4 && $('gen-summary').textContent.includes('Расходов') && $('gen-summary').textContent.includes('В среднем за день') && $('gen-summary').textContent.includes('Средний расход'), 'поездки: плитки «Всего, Расходов, В среднем за день, Средний расход»');
ok($('gen-summary').textContent.includes('400') && !$('gen-summary').textContent.includes('Автомобиль'), 'в поездках только их сумма: ' + $('gen-summary').textContent.slice(0, 60));
ok($('gen-sources-block').hidden === true, 'у одного раздела блока «По разделам» нет');
ok($('gen-chart-title').textContent.startsWith('Расходы на поездки'), 'заголовок графика назван по разделу: ' + $('gen-chart-title').textContent);
ok($('gen-categories').children.length === 1 && $('gen-categories').children[0].textContent.includes('Жильё') && !$('gen-categories').children[0].textContent.includes('Поездки'), 'категории без подписи раздела');
renderGeneralView(buildGeneralModel({ kind: 'month', items: dailyItems, today, only: 'daily' }));
ok($('gen-summary').textContent.includes('121') && $('gen-chart-title').textContent.startsWith('Ежедневные расходы'), 'расходы: свои итоги и заголовок');
renderGeneralView(buildGeneralModel({ kind: 'year', items: dailyItems, today, only: 'daily' }));
const oneBars = $('gen-chart').children[0].find((n) => n.tag === 'rect' && n.attrs.class?.startsWith('bar-src-'));
ok(oneBars.length > 0 && oneBars.every((b) => b.attrs.class === 'bar-src-daily'), 'столбики одного цвета (зелёные): ' + oneBars.length);
ok($('gen-legend').children.length === 1 && $('gen-groups').children[0].textContent.includes('расход'), 'легенда из одного раздела, в списке месяцев число расходов');
const oneHit = $('gen-chart').children[0].find((n) => n.attrs.class === 'bar-hit');
oneHit[10].fire('click');
ok($('gen-chart-info').textContent.includes('Расходов') && !$('gen-chart-info').textContent.includes('Поездки'), 'подробности месяца для одного раздела: ' + $('gen-chart-info').textContent);
renderGeneralView(buildGeneralModel({ kind: 'month', items: dailyItems, today }));
ok($('gen-sources-block').hidden === false && $('gen-summary').textContent.includes('Автомобиль'), 'обратно на «Все»: блок разделов и плитки разделов');

// 4. Пустой период
renderGeneralView(buildGeneralModel({ kind: 'lastYear', items, today }));
ok($('gen-details').hidden === true && $('gen-empty').hidden === false, 'пустой период: подсказка вместо графиков');
ok($('gen-summary').children.length === 4, 'плитки с нулями остаются');

console.log(failed ? `Провалено ${failed} из ${total}` : `Проверок общей статистики: ${total} из ${total} пройдено`);
process.exit(failed ? 1 : 0);
