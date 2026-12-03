// Журнал автомобиля (линия времени): подставной DOM, настоящие history-view и stats.buildHistory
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

const { buildHistory } = await import('./stats.js');
const { renderHistory } = await import('./history-view.js');
const $ = getEl;

const categories = [{ id: 1, name: 'Топливо', kind: 'fuel' }, { id: 2, name: 'Ремонт', kind: 'regular' }];
const records = [
  { id: 1, date: '2026-10-19', mileage: 32115, amount: 46.88, category_id: 1, liters: 30.15, comment: '' },
  { id: 2, date: '2026-11-18', mileage: 32196, amount: 31, category_id: 2, comment: 'Фильтр салона' },
  { id: 3, date: '2026-09-25', mileage: 31870, amount: 44.59, category_id: 1, liters: 30.02, comment: 'АЗС у дома' },
  { id: 4, date: '2026-11-19', mileage: 32250, amount: 10, category_id: 2, comment: '' },
];
let selected = null;
renderHistory(buildHistory({ records, categories, selection: 'all' }), { onSelect: (r) => { selected = r; } });
const rows = $('history-list').children;
ok(rows.length === 4 && rows.every((r) => r.className === 'tl-item'), 'четыре записи на линии времени');
ok($('history-summary').textContent.includes('4 записи') && $('history-summary').textContent.includes('всего'), 'итог под фильтром: ' + $('history-summary').textContent);
ok(rows[0].textContent.includes('19.11.2026') && rows[0].textContent.includes('32') && rows[0].textContent.includes('км'), 'слева дата и пробег');
ok(rows[3].textContent.includes('25.09.2026'), 'новые сверху, старые ниже');
// Пробег с разделителем тысяч (неразрывный пробел: число не переносится по строкам), времени записи нет
const kmText = (li) => li.children[1].find((n) => n.className === 'tl-km')[0].textContent;
ok(kmText(rows[0]) === '32\u00A0250 км' && kmText(rows[1]) === '32\u00A0196 км' && kmText(rows[3]) === '31\u00A0870 км', 'пробег с разделителем тысяч: ' + JSON.stringify(kmText(rows[0])));
ok(!/\d{1,2}:\d{2}/.test(rows[0].textContent), 'времени в записи нет');

const card = (li) => li.children[1];
const part = (li, cls) => card(li).find((n) => n.className === cls)[0];
ok(part(rows[1], 'tl-title').textContent === 'Ремонт' && part(rows[1], 'tl-sub').textContent === 'Фильтр салона', 'название категории и комментарий');
ok(card(rows[0]).find((n) => n.className === 'tl-sub').length === 0, 'без комментария подписи нет');
const fuel = rows.find((r) => part(r, 'tl-title').textContent === 'Топливо' && r.textContent.includes('46,88'));
ok(part(fuel, 'tl-sub').textContent === '30,15 л', 'у топлива подпись — литры: ' + part(fuel, 'tl-sub').textContent);
const fuelWithNote = rows.find((r) => r.textContent.includes('44,59'));
ok(part(fuelWithNote, 'tl-sub').textContent === '30,02 л · АЗС у дома', 'литры и комментарий через точку');
ok(part(fuel, 'tl-amount').textContent.includes('46,88') && part(rows[1], 'tl-amount').textContent.includes('31'), 'сумма справа');

const iconOf = (li) => li.children[0];
ok(iconOf(rows[0]).className === 'tl-icon' && iconOf(rows[0]).find((n) => n.tag === 'svg').length === 1, 'у записи есть иконка');
ok(iconOf(fuel).find((n) => n.tag === 'path').length === 4 && iconOf(rows[1]).find((n) => n.tag === 'path').length === 1, 'иконка топлива (колонка) отличается от иконки остальных (ключ)');

rows[1].fire('click');
ok(selected && selected.id === 2, 'нажатие открывает запись на изменение');
selected = null;
const pressed = []; rows[2].listeners.keydown[0]({ key: 'Enter', preventDefault() { pressed.push(1); } });
ok(selected && pressed.length === 1, 'Enter тоже открывает запись');

renderHistory(buildHistory({ records, categories, selection: 'fuel' }), { onSelect() {} });
ok($('history-list').children.length === 2 && $('history-summary').textContent.includes('2 записи'), 'фильтр «Топливо» оставляет две записи');

renderHistory(buildHistory({ records: [], categories, selection: 'all' }), { onSelect() {} });
ok($('history-list').children.length === 1 && $('history-list').children[0].className === 'empty' && $('history-summary').textContent === '', 'пустой журнал: подсказка');

console.log(failed ? `Провалено ${failed} из ${total}` : `Проверок журнала: ${total} из ${total} пройдено`);
process.exit(failed ? 1 : 0);
