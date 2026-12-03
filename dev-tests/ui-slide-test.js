// Проверка showTab (анимация «страницы рядом») на подставном DOM: в песочнице нет браузера
let failed = 0, total = 0;
const ok = (c, m) => { total++; if (!c) { failed++; console.log('ПРОВАЛ:', m); } };

class El {
  constructor(id) { this.id = id; this.hidden = false; this.value = ''; this.files = []; this.attrs = {}; this.cls = new Set(); this.listeners = {}; this.style = {}; this.textContent = '';
    const self = this;
    this.classList = { add: (...c) => c.forEach((x) => self.cls.add(x)), remove: (...c) => c.forEach((x) => self.cls.delete(x)),
      contains: (c) => self.cls.has(c), toggle(c, on) { on ? self.cls.add(c) : self.cls.delete(c); } };
  }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(t, f) { (this.listeners[t] ??= new Set()).add(f); }
  removeEventListener(t, f) { this.listeners[t]?.delete(f); }
  fire(t, target = this) { [...(this.listeners[t] ?? [])].forEach((f) => f({ target })); }
  focus() {}
  get offsetWidth() { return 1; }
}
const els = {};
globalThis.document = { getElementById: (id) => (els[id] ??= new El(id)), addEventListener() {}, activeElement: null };
let reduce = false, scrollY = 0, scrolledTo = null;
globalThis.window = { matchMedia: () => ({ matches: reduce }), get scrollY() { return scrollY; }, scrollTo: (...a) => { scrolledTo = a; scrollY = 0; }, innerWidth: 390 };
// таймеры — вручную
let timers = []; let now = 0;
globalThis.setTimeout = (f, ms) => { const t = { f, at: now + ms, id: timers.length + 1 }; timers.push(t); return t.id; };
globalThis.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
const advance = (ms) => { now += ms; const due = timers.filter((t) => t.at <= now); timers = timers.filter((t) => t.at > now); due.forEach((t) => t.f()); };

const { showTab, initTabs } = await import('./ui.js');
const $ = (id) => document.getElementById(id);
const P = { entry: $('view-entry'), history: $('view-history'), stats: $('view-stats') };
const box = $('panels');
const visible = () => Object.entries(P).filter(([, e]) => !e.hidden).map(([k]) => k);
const classesOf = (e) => [...e.cls].sort().join(',');

// Приложение открывается на «Расходах» (первая вкладка), поэтому первый показ «Автомобиля» делаем без анимации
reduce = true;
showTab('entry');
reduce = false;
ok(visible().join() === 'entry' && !box.cls.has('sliding'), 'первый показ без анимации');

scrollY = 250;
showTab('history');
ok(visible().sort().join() === 'entry,history', 'во время анимации видны обе панели: ' + visible());
ok(box.cls.has('sliding'), 'контейнер sliding');
ok(P.entry.cls.has('page-out-forward') && P.history.cls.has('page-in-forward'), 'классы вперёд');
ok(P.entry.style.marginTop === '-250px', 'уходящая панель сдвинута на scrollY: ' + P.entry.style.marginTop);
ok(scrolledTo?.[0] === 0 && scrolledTo?.[1] === 0, 'прокрутка сброшена наверх');
ok($('tab-entry').attrs['aria-selected'] === 'true', 'иконка «Автомобиль» подсвечена и на странице журнала');

P.history.fire('animationend', new El('child'));
ok(box.cls.has('sliding'), 'вложенная анимация не в счёт');

P.history.fire('animationend', P.history);
ok(visible().join() === 'history' && !box.cls.has('sliding'), 'после animationend виден только журнал');
ok(classesOf(P.entry) === '' && classesOf(P.history) === '' && P.entry.style.marginTop === '', 'классы и margin сняты');
ok(timers.length === 0, 'страховочный таймер снят: ' + timers.length);

showTab('entry');
ok(P.history.cls.has('page-out-back') && P.entry.cls.has('page-in-back'), 'классы назад');
advance(450);
ok(visible().join() === 'entry' && !box.cls.has('sliding') && classesOf(P.entry) === '', 'страховочный таймер завершил показ');

showTab('history');
showTab('stats');
ok(visible().sort().join() === 'history,stats', 'после быстрого второго переключения видны журнал (уходит) и статистика (входит): ' + visible());
ok(!P.entry.cls.size && P.history.cls.has('page-out-forward') && P.stats.cls.has('page-in-forward'), 'классы только у актуальной пары');
ok(P.entry.hidden === true, 'самая первая панель скрыта');
advance(450);
ok(visible().join() === 'stats' && !box.cls.has('sliding') && timers.length === 0, 'итог быстрой серии: виден только stats, таймеров нет');

showTab('history');
showTab('history');
ok(visible().sort().join() === 'history,stats' && box.cls.has('sliding'), 'showTab той же вкладки во время анимации ничего не ломает');
advance(450);
ok(visible().join() === 'history', 'и анимация потом завершается');

reduce = true;
showTab('stats');
ok(visible().join() === 'stats' && !box.cls.has('sliding'), 'при «Уменьшить движение» переключение мгновенное');
reduce = false;

$('screen-main').hidden = true;
showTab('entry');
ok(visible().join() === 'entry' && !box.cls.has('sliding'), 'при открытых настройках без анимации');
$('screen-main').hidden = false;

window.matchMedia = undefined;
showTab('history');
ok(box.cls.has('sliding'), 'без matchMedia анимация включается, ошибок нет');
advance(450);
ok(visible().join() === 'history', 'и завершается');

// Четвёртая вкладка: заголовок страницы меняется
showTab('trips');
advance(450);
ok($('app-title').textContent === 'Путешествия' && $('header-mileage').hidden === true, 'на вкладке поездок заголовок «Путешествия», пробег скрыт');
showTab('entry');
advance(450);
ok($('app-title').textContent === 'Автомобиль' && $('header-mileage').hidden === false, 'на остальных вкладках «Автомобиль» и пробег');

// Порядок вкладок: Расходы, Автомобиль, Журнал, Поездки, Аналитика
showTab('stats');
advance(450);
ok($('app-title').textContent === 'Аналитика' && $('header-mileage').hidden === true, 'на вкладке аналитики заголовок «Аналитика», пробег скрыт');
showTab('daily');
ok($('view-daily').cls.has('page-in-back') && $('view-stats').cls.has('page-out-back'), 'из аналитики в расходы — движение назад: расходы самые первые');
advance(450);
ok($('app-title').textContent === 'Расходы' && $('header-mileage').hidden === true, 'на вкладке расходов заголовок «Расходы»');
showTab('entry');
ok($('view-entry').cls.has('page-in-forward'), 'из расходов в автомобиль — вперёд: автомобиль вторым');
advance(450);
showTab('trips');
ok($('view-trips').cls.has('page-in-forward'), 'из автомобиля в поездки — вперёд');
advance(450);
showTab('stats');
ok($('view-stats').cls.has('page-in-forward'), 'из поездок в аналитику — вперёд: аналитика последняя');
advance(450);

// Одна иконка «Автомобиль» на две страницы (ввод и журнал)
initTabs();
showTab('history'); advance(450);
ok($('tab-entry').attrs['aria-selected'] === 'true' && $('tab-stats').attrs['aria-selected'] === 'false', 'на журнале иконка «Автомобиль» подсвечена');
showTab('trips'); advance(450);
ok($('tab-entry').attrs['aria-selected'] === 'false' && $('tab-trips').attrs['aria-selected'] === 'true', 'на поездках иконка автомобиля не подсвечена');
$('tab-entry').fire('click'); advance(450);
ok(visible().join() === 'history', 'иконка возвращает на последнюю страницу автомобиля (журнал)');
$('tab-entry').fire('click'); advance(450);
ok(visible().join() === 'history' && !box.cls.has('sliding'), 'повторное нажатие на иконку ничего не меняет');
$('cv-history-input').fire('click'); advance(450);
ok(visible().join() === 'entry', 'переключатель «Ввод» на странице журнала открывает ввод');
$('cv-entry-journal').fire('click'); advance(450);
ok(visible().join() === 'history', 'переключатель «Журнал» на странице ввода открывает журнал');
$('cv-history-input').fire('click'); advance(450);
showTab('stats'); advance(450);
$('tab-entry').fire('click'); advance(450);
ok(visible().join() === 'entry', 'после ухода со страницы ввода иконка возвращает на ввод');

console.log(failed ? `Провалено ${failed} из ${total}` : `Проверок анимации и вкладок: ${total} из ${total} пройдено`);
process.exit(failed ? 1 : 0);
