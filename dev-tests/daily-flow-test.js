// Сценарий вкладки «Расходы» (ежедневные траты) целиком: подставные DOM и IndexedDB в памяти, настоящие trips-app / trips-view / storage / trips
let failed = 0, total = 0;
const ok = (c, m) => { total++; if (!c) { failed++; console.log('ПРОВАЛ:', m); } };

// ---- Dexie в памяти (только то, что нужно приложению) ----
class Table {
  constructor() { this.rows = new Map(); this.next = 1; }
  async put(o) { if (o.id === undefined) o.id = this.next++; else this.next = Math.max(this.next, o.id + 1); this.rows.set(o.id, { ...o }); return o.id; }
  add(o) { return this.put(o); }
  async bulkAdd(list) { for (const o of list) await this.put(o); }
  async toArray() { return [...this.rows.values()].map((r) => ({ ...r })); }
  async delete(id) { this.rows.delete(id); }
  async bulkDelete(ids) { ids.forEach((id) => this.rows.delete(id)); }
  async clear() { this.rows.clear(); }
  async count() { return this.rows.size; }
  where(field) {
    const self = this;
    return { equals: (v) => ({
      count: async () => [...self.rows.values()].filter((r) => r[field] === v).length,
      toArray: async () => [...self.rows.values()].filter((r) => r[field] === v).map((r) => ({ ...r })),
      delete: async () => { for (const r of [...self.rows.values()]) if (r[field] === v) self.rows.delete(r.id); },
    }) };
  }
  orderBy(field) {
    const self = this;
    const sorted = () => [...self.rows.values()].sort((a, b) => String(a[field]).localeCompare(String(b[field])));
    return { primaryKeys: async () => sorted().map((r) => r.id), reverse: () => ({ toArray: async () => sorted().reverse() }) };
  }
}
globalThis.Dexie = class {
  constructor() { for (const n of ['records', 'categories', 'snapshots', 'trips', 'trip_expenses', 'daily_expenses']) this[n] = new Table(); }
  version() { return { stores() {} }; }
  async transaction(...args) { return args[args.length - 1](); }
};

// ---- Подставной DOM ----
class El {
  constructor(id) {
    this.id = id; this.hidden = false; this.value = ''; this.attrs = {}; this.cls = new Set(); this.listeners = {}; this.style = {};
    this.children = []; this._text = ''; this.className = ''; this.tabIndex = 0; this.previousElementSibling = null;
    const self = this;
    this.classList = { add: (...c) => c.forEach((x) => self.cls.add(x)), remove: (...c) => c.forEach((x) => self.cls.delete(x)), contains: (c) => self.cls.has(c), toggle(c, on) { on ? self.cls.add(c) : self.cls.delete(c); } };
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(' '); }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k]; }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  removeEventListener() {}
  fire(t) { (this.listeners[t] ?? []).forEach((f) => f({ target: this, key: '', preventDefault() {} })); }
  async fireAsync(t) { for (const f of this.listeners[t] ?? []) await f({ target: this, preventDefault() {} }); await tick(); }
  append(...n) { this.children.push(...n); }
  replaceChildren(...n) {
    this.children = n; this._text = '';
    if (n.length && n[0].value !== undefined && n[0].tag === 'option' && !n.some((o) => o.value === this.value)) this.value = n[0].value;
  }
  focus() {}
  setSelectionRange() {}
}
const els = {};
const getEl = (id) => (els[id] ??= Object.assign(new El(id), { previousElementSibling: new El(id + '-label') }));
globalThis.document = { getElementById: getEl, createElement: (tag) => Object.assign(new El(tag), { tag }), createElementNS: (ns, tag) => Object.assign(new El(tag), { tag }), addEventListener() {}, activeElement: null };
let confirmAnswer = true;
globalThis.window = { scrollTo() {}, scrollY: 0, matchMedia: () => ({ matches: false }), confirm: () => confirmAnswer, innerWidth: 390 };
globalThis.confirm = () => confirmAnswer;
const meta = new Map();
globalThis.localStorage = { getItem: (k) => meta.get(k) ?? null, setItem: (k, v) => meta.set(k, String(v)), removeItem: (k) => meta.delete(k) };
const tick = () => new Promise((r) => setTimeout(r, 0));

const storage = await import('./storage.js');
const daily = await import('./daily-app.js');
const { buildBackup, validateBackup, today } = await import('./logic.js');
const { shiftMonth, monthOf } = await import('./daily.js');
const $ = getEl;

const nameOf = (b) => b.children.find((c) => c.className === 'cat-name').textContent; // название внутри плитки
const chip = (name) => $('df-categories').children.find((b) => nameOf(b) === name);
const selectedChips = () => $('df-categories').children.filter((b) => b.attrs['aria-pressed'] === 'true').map(nameOf);
const toast = $('toast');
let changes = 0, before = 0;
await daily.initDaily({ beforeChange: async () => { before++; }, afterChange: () => { changes++; } });
const thisMonth = monthOf(today());
const prevMonth = shiftMonth(thisMonth, -1);

// 1. Запуск
const cats = await storage.getCategories('daily');
ok(cats.length === 11 && cats.some((c) => c.name === 'Продукты') && cats.every((c) => c.kind === 'regular'), 'категории расходов созданы: ' + cats.length);
ok($('df-categories').children.length === 11 && selectedChips().length === 0, 'одиннадцать плиток, ни одна не выбрана');
ok($('df-date').value === today() && $('df-date').max === today(), 'дата — сегодня, будущее недоступно');
ok($('df-banner').hidden === true && $('df-delete').hidden === true && $('df-cancel').hidden === true, 'кнопок изменения нет');
ok($('daily-month-title').textContent.length > 0 && $('daily-month-next').disabled === true && $('daily-month-prev').disabled === true, 'месяц показан, стрелки неактивны');
ok($('daily-list').children[0].className === 'empty' && $('daily-sub').textContent === 'В этом месяце расходов нет', 'пустой месяц: подсказка');
await storage.seedSectionCategoriesIfMissing('daily', [{ section: 'daily', name: 'X', kind: 'regular' }]);
ok((await storage.getCategories('daily')).length === 11, 'повторный запуск не дублирует категории');

// Плитки: у каждой значок и название, неизвестные категории получают общий значок
ok($('df-categories').children.every((b) => b.className === 'cat-tile' && b.children[0].className === 'cat-icon' && b.children[0].children[0].tag === 'svg'), 'у каждой плитки есть значок');
ok($('df-categories').children.every((b) => b.children[0].children[0].children.length >= 1), 'значки нарисованы');

ok($('df-categories').children.every((b) => b.title === nameOf(b)), 'у каждой плитки полное название в подсказке (title)');
ok($('df-categories').children.every((b) => !b.cls.has('cat-long')), 'у стандартных категорий мелкий шрифт не нужен');

// 2. Пустая форма не сохраняется
await $('daily-form').fireAsync('submit');
ok($('error-df-amount').textContent !== '' && $('error-df-categories').textContent === 'Выберите категорию' && (await storage.getDailyExpenses()).length === 0, 'пустая форма: ошибки суммы и категории, ничего не сохранено');
chip('Продукты').fire('click');
ok($('error-df-categories').textContent === '' && selectedChips().join() === 'Продукты', 'выбор плитки убирает ошибку и подсвечивает её');
chip('Транспорт').fire('click');
ok(selectedChips().join() === 'Транспорт', 'выбрана всегда одна плитка');

// 3. Первый расход
chip('Продукты').fire('click');
$('df-amount').value = '45,5'; $('df-comment').value = 'хлеб';
await $('daily-form').fireAsync('submit');
let list = await storage.getDailyExpenses();
ok(list.length === 1 && list[0].amount === 45.5 && list[0].comment === 'хлеб' && list[0].date === today(), 'расход сохранён');
ok($('df-amount').value === '' && $('df-comment').value === '' && selectedChips().length === 0 && $('df-date').value === today(), 'форма очищена для следующего расхода');
ok($('daily-list').children.length === 1 && $('daily-list').children[0].textContent.includes('45,5') && $('daily-list').children[0].textContent.includes('Продукты'), 'расход появился в списке');
ok($('daily-total').textContent.includes('45,5') && $('daily-sub').textContent.includes('1 расход'), 'итог месяца обновился: ' + $('daily-sub').textContent);
ok(changes === 1 && before === 1, 'изменение учтено для напоминания о копии и автокопии');
ok(toast.classList.contains('has-action') && toast.children[0]?.textContent === 'Изменить', 'сообщение с кнопкой «Изменить»');

// 4. «Изменить» из сообщения
toast.children[0].fire('click');
ok($('df-banner').hidden === false && $('df-delete').hidden === false && $('df-cancel').hidden === false && $('df-amount').value === '45,5' && selectedChips().join() === 'Продукты', 'расход открылся на изменение');
$('df-cancel').fire('click');
ok($('df-banner').hidden === true && $('df-amount').value === '' && (await storage.getDailyExpenses()).length === 1, 'Отмена закрывает изменение без правок');

// 5. Изменение из списка
$('daily-list').children[0].fire('click');
$('df-amount').value = '50';
await $('daily-form').fireAsync('submit');
list = await storage.getDailyExpenses();
ok(list.length === 1 && list[0].amount === 50 && list[0].id === 1, 'изменение перезаписало, а не добавило');
ok(!toast.classList.contains('has-action') && $('df-banner').hidden === true, 'после изменения форма снова обычная');

// 6. Порядок плиток по частоте
for (let i = 0; i < 2; i++) {
  chip('Транспорт').fire('click'); $('df-amount').value = '4'; await $('daily-form').fireAsync('submit');
}
ok(nameOf($('df-categories').children[0]) === 'Транспорт' && nameOf($('df-categories').children[1]) === 'Продукты', 'частые категории первыми: ' + $('df-categories').children.slice(0, 2).map(nameOf).join());

// 7. Другой месяц
chip('Дети').fire('click'); $('df-amount').value = '300'; $('df-date').value = prevMonth + '-15';
await $('daily-form').fireAsync('submit');
ok((await storage.getDailyExpenses()).length === 4, 'расход прошлого месяца сохранён');
ok($('daily-list').children.length === 1 && $('daily-list').children[0].textContent.includes('Дети') && $('daily-total').textContent.includes('300'), 'показан тот месяц, куда попал расход');
ok($('daily-month-next').disabled === false && $('daily-month-prev').disabled === true, 'в самом раннем месяце назад нельзя, вперёд можно');
$('daily-month-next').fire('click');
ok($('daily-list').children.length === 3 && $('daily-month-next').disabled === true && $('daily-month-prev').disabled === false, 'стрелка вперёд вернула текущий месяц');
$('daily-month-prev').fire('click');
ok($('daily-list').children.length === 1, 'стрелка назад показывает прошлый месяц');
$('daily-month-next').fire('click');

// 8. Ошибки ввода
chip('Дом').fire('click'); $('df-amount').value = '12'; $('df-date').value = shiftMonth(thisMonth, 1) + '-01';
await $('daily-form').fireAsync('submit');
ok($('error-df-date').textContent === 'Дата не может быть в будущем' && (await storage.getDailyExpenses()).length === 4, 'дата в будущем не сохраняется');
$('df-date').value = today(); $('df-amount').value = '1,234';
await $('daily-form').fireAsync('submit');
ok($('error-df-amount').textContent.includes('двух знаков') && (await storage.getDailyExpenses()).length === 4, 'три знака после запятой не сохраняются');
$('df-amount').fire('input');
ok($('error-df-amount').textContent === '', 'подсказка исчезает при правке поля');
$('df-cancel').fire('click'); // форма не в режиме изменения: кнопка скрыта, но вызов безопасен
ok($('df-amount').value === '' && selectedChips().length === 0, 'сброс формы очищает и плитки');

// 9. Удаление
$('daily-list').children[0].fire('click');
const removing = $('df-amount').value;
confirmAnswer = false; await $('df-delete').fireAsync('click');
ok((await storage.getDailyExpenses()).length === 4, 'отказ в подтверждении ничего не удаляет');
confirmAnswer = true; const beforeDelete = before; await $('df-delete').fireAsync('click');
ok((await storage.getDailyExpenses()).length === 3 && before === beforeDelete + 1 && $('df-banner').hidden === true, 'удаление: расход убран, автокопия сделана, форма сброшена (' + removing + ')');

// 10. Копия, автокопия, восстановление
const backup = JSON.parse(JSON.stringify(buildBackup(
  [{ id: 100, section: 'car', name: 'Топливо', kind: 'fuel' }, ...(await storage.getCategories('daily'))], [], new Date(), daily.getDailyData(),
)));
const check = validateBackup(backup, { requiredSection: 'car' });
ok(check.ok && check.summary.dailyExpenses === 3 && backup.schemaVersion === 3, 'копия с расходами проходит проверку: ' + check.errors.join());
await storage.saveSnapshot('тест', 'safety');
const snap = (await storage.getSnapshots())[0];
ok(snap.counts.dailyExpenses === 3 && snap.data.dailyExpenses.length === 3, 'автокопия содержит ежедневные расходы');

$('daily-list').children[0].fire('click'); // открыт на изменение, затем данные заменяются
await storage.replaceAllData({ categories: backup.categories, records: [], dailyExpenses: [] });
await daily.refreshDaily();
ok((await storage.getDailyExpenses()).length === 0 && $('df-banner').hidden === true && $('daily-list').children[0].className === 'empty', 'после замены данных расходов нет, изменение закрыто');
await storage.replaceAllData(snap.data);
await daily.refreshDaily();
ok((await storage.getDailyExpenses()).length === 3 && $('daily-list').children.length === 2, 'возврат из автокопии вернул расходы (3 всего, 2 в этом месяце)');

// 11. Копия старого формата (без ежедневных расходов): расходы очищаются, категории заводятся заново
const oldCats = backup.categories.filter((c) => c.section !== 'daily');
await storage.replaceAllData({ categories: oldCats, records: [] });
await daily.refreshDaily();
ok((await storage.getDailyExpenses()).length === 0 && (await storage.getCategories('daily')).length === 11 && $('df-categories').children.length === 11, 'копия без раздела: расходов нет, категории созданы заново');

// 12. Правка категорий (как в настройках): добавить, скрыть, вернуть, удалить
const { validateCategory } = await import('./logic.js');
async function reloadDaily() { await daily.refreshDaily(); }
const sectionCats = async () => storage.getCategories('daily');
const addV = validateCategory({ name: '  Питомцы ', kind: 'regular', section: 'daily' }, await sectionCats());
ok(addV.ok && addV.category.name === 'Питомцы' && addV.category.section === 'daily', 'новая категория проходит проверку');
ok(!validateCategory({ name: 'продукты', kind: 'regular', section: 'daily' }, await sectionCats()).ok, 'повтор названия (без учёта регистра) не проходит');
await storage.saveCategory(addV.category);
await reloadDaily();
ok($('df-categories').children.length === 12 && chip('Питомцы'), 'новая категория появилась плиткой: ' + $('df-categories').children.length);
ok((await storage.getAllCategories()).some((c) => c.name === 'Питомцы' && c.section === 'daily'), 'категория есть в общем списке для копии');
chip('Питомцы').fire('click'); $('df-amount').value = '30';
await $('daily-form').fireAsync('submit');
const pet = (await sectionCats()).find((c) => c.name === 'Питомцы');
ok((await storage.countCategoryUsage('daily', pet.id)) === 1 && (await storage.countCategoryUsage('daily', 99999)) === 0, 'счётчик использования категории раздела');
await storage.saveCategory({ ...pet, archived: true });
await reloadDaily();
ok($('df-categories').children.length === 11 && !chip('Питомцы'), 'скрытая категория пропала из плиток');
ok($('daily-list').children.some((li) => li.textContent.includes('Питомцы')), 'но расход со скрытой категорией остался в списке');
$('daily-list').children.find((li) => li.textContent.includes('Питомцы')).fire('click');
ok(chip('Питомцы') && selectedChips().join() === 'Питомцы', 'при изменении такого расхода его категория ещё видна');
$('df-cancel').fire('click');
await storage.saveCategory({ ...pet, archived: false });
await reloadDaily();
ok($('df-categories').children.length === 12 && chip('Питомцы'), 'возвращённая категория снова в плитках');
const spare = { section: 'daily', name: 'Лишняя', kind: 'regular', archived: false };
spare.id = await storage.saveCategory(spare);
ok((await storage.countCategoryUsage('daily', spare.id)) === 0, 'у новой категории расходов нет — её можно удалить');
await storage.deleteCategory(spare.id);
ok(!(await sectionCats()).some((c) => c.name === 'Лишняя'), 'удаление убирает категорию');

// Старая категория с длинным словом (добавленная до ограничения): плитка берёт мелкий шрифт
const longCat = { section: 'daily', name: 'Электричество', kind: 'regular', archived: false };
longCat.id = await storage.saveCategory(longCat);
await reloadDaily();
ok(chip('Электричество').cls.has('cat-long') && !chip('Питомцы').cls.has('cat-long'), 'у плитки с длинным словом мелкий шрифт, у остальных обычный');
await storage.deleteCategory(longCat.id);
await reloadDaily();

// 14. Расход открывают из другого места («Аналитика»): после изменения, отмены и удаления возвращаемся туда
chip('Продукты').fire('click'); $('df-amount').value = '10';
await $('daily-form').fireAsync('submit');
const outside = (await storage.getDailyExpenses()).at(-1);
let outsideBack = 0;
const outsideDone = () => { outsideBack++; };
ok(daily.editDailyExpense(outside.id, outsideDone) === true && $('df-banner').hidden === false && $('df-amount').value === '10', 'расход открылся на изменение из другого места');
$('df-amount').value = '';
await $('daily-form').fireAsync('submit');
ok(outsideBack === 0 && $('error-df-amount').textContent !== '', 'при ошибке в форме возврата нет');
$('df-amount').value = '12';
await $('daily-form').fireAsync('submit');
ok(outsideBack === 1 && (await storage.getDailyExpenses()).find((e) => e.id === outside.id).amount === 12, 'после сохранения вернулись (один раз)');
daily.editDailyExpense(outside.id, outsideDone);
$('df-cancel').fire('click');
ok(outsideBack === 2 && $('df-banner').hidden === true, 'отмена тоже возвращает');
daily.editDailyExpense(outside.id, outsideDone);
confirmAnswer = false; await $('df-delete').fireAsync('click'); confirmAnswer = true;
ok(outsideBack === 2, 'отказ в подтверждении удаления никуда не возвращает');
// из самого списка расходов возврат «наружу» не нужен
$('daily-list').children.find((li) => li.textContent.includes('12')).fire('click');
$('df-amount').value = '13';
await $('daily-form').fireAsync('submit');
ok(outsideBack === 2, 'расход, открытый из списка, наружу не возвращает');
ok(daily.editDailyExpense(99999, outsideDone) === false && outsideBack === 2, 'несуществующий расход не открывается');
// начали правку из аналитики, но открыли другой расход из списка: возврата «наружу» уже нет
daily.editDailyExpense(outside.id, outsideDone);
$('daily-list').children[0].fire('click');
await $('daily-form').fireAsync('submit');
ok(outsideBack === 2, 'после выбора другого расхода из списка возврат «наружу» сбрасывается');
daily.editDailyExpense(outside.id, outsideDone);
confirmAnswer = true; await $('df-delete').fireAsync('click');
ok(outsideBack === 3 && !(await storage.getDailyExpenses()).some((e) => e.id === outside.id), 'удаление возвращает и удаляет расход');

// 13. Режим аналитики запоминается
ok(storage.getStatsScope() === 'all', 'по умолчанию аналитика показывает всё');
for (const scope of ['car', 'trips', 'daily', 'all']) { storage.setStatsScope(scope); ok(storage.getStatsScope() === scope, `режим «${scope}» запоминается`); }
storage.setStatsScope('мусор');
ok(storage.getStatsScope() === 'all', 'неизвестное значение превращается в «всё»');
meta.set('finance_stats_scope', 'general');
ok(storage.getStatsScope() === 'all', 'прежнее значение «general» читается как «всё»');

console.log(failed ? `Провалено ${failed} из ${total}` : `Проверок сценария расходов: ${total} из ${total} пройдено`);
process.exit(failed ? 1 : 0);
