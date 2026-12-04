// Сценарий вкладки «Поездки» целиком: подставные DOM и IndexedDB в памяти, настоящие trips-app / trips-view / storage / trips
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
}
const els = {};
const getEl = (id) => (els[id] ??= Object.assign(new El(id), { previousElementSibling: new El(id + '-label') }));
globalThis.document = { getElementById: getEl, createElement: (tag) => Object.assign(new El(tag), { tag }), addEventListener() {}, activeElement: null };
let confirmAnswer = true;
globalThis.window = { scrollTo() {}, scrollY: 0, matchMedia: () => ({ matches: false }), confirm: () => confirmAnswer, innerWidth: 390 };
globalThis.confirm = () => confirmAnswer;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const tick = () => new Promise((r) => setTimeout(r, 0));

const storage = await import('./storage.js');
const trips = await import('./trips-app.js');
const { buildBackup, validateBackup } = await import('./logic.js');
const $ = getEl;

let changes = 0, before = 0;
await trips.initTrips({ beforeChange: async () => { before++; }, afterChange: () => { changes++; } });

// 1. Запуск: категории поездок заведены, список пуст
const cats = await storage.getCategories('travel');
ok(cats.length === 6 && cats.some((c) => c.name === 'Жильё'), 'категории поездок созданы: ' + cats.length);
ok($('trips-list').children.length === 1 && $('trips-list').children[0].className === 'empty', 'пустой список показывает подсказку');
ok($('trips-screen-list').hidden === false && $('trip-form').hidden === true, 'виден только список');
await storage.seedSectionCategoriesIfMissing('travel', [{ section: 'travel', name: 'X', kind: 'regular' }]);
ok((await storage.getCategories('travel')).length === 6, 'повторный запуск не дублирует категории');

// 2. Новая поездка
$('trip-new').fire('click');
ok($('trip-form').hidden === false && $('trips-screen-list').hidden === true, 'открылась форма новой поездки');
ok($('tf-currency').value === 'EUR' && $('field-tf-rate').hidden === false, 'по умолчанию евро, строка курса видна');
await $('trip-form').fireAsync('submit');
ok($('error-tf-name').textContent !== '' && (await storage.getTrips()).length === 0, 'пустая форма не сохраняется, есть ошибка');
$('tf-name').value = 'Берлин'; $('tf-date-from').value = '2026-10-12'; $('tf-date-to').value = '2026-10-18'; $('tf-rate').value = '4,32';
await $('trip-form').fireAsync('submit');
const saved = await storage.getTrips();
ok(saved.length === 1 && saved[0].rate === 4.32 && saved[0].currency === 'EUR', 'поездка сохранена');
ok($('trips-screen-trip').hidden === false && $('trip-title').textContent === 'Берлин', 'после сохранения открылась поездка');
ok($('trip-dates').textContent.startsWith('12–18 окт 2026') && $('trip-dates').textContent.includes('7 дней'), 'даты и число дней: ' + $('trip-dates').textContent);
ok($('trip-sub').textContent === 'Расходов пока нет' && $('trip-categories-block').hidden === true, 'пустая поездка');
ok(changes === 1 && before === 1, 'изменение учтено для напоминания о копии');

// 3. Расход в евро
$('expense-new').fire('click');
ok($('expense-form').hidden === false, 'открылась форма расхода');
ok($('ef-currency').value === 'EUR' && $('ef-rate').value === '4,32' && $('field-ef-rate').hidden === false, 'валюта и курс взяты из поездки');
ok($('ef-rate-hint').textContent === 'Курс поездки', 'подсказка про курс: ' + $('ef-rate-hint').textContent);
const eating = (await storage.getCategories('travel')).find((c) => c.name === 'Еда');
$('ef-category').value = String(eating.id); $('ef-date').value = '2026-10-13'; $('ef-amount').value = '45';
$('ef-amount').fire('input');
ok($('ef-preview').textContent.includes('194,4') && $('ef-preview').textContent.includes('zł'), 'предпросмотр в злотых: ' + $('ef-preview').textContent);
$('ef-rate').value = '4,5'; $('ef-rate').fire('input');
ok($('ef-preview').textContent.includes('202,5') && $('ef-rate-hint').textContent.startsWith('Курс изменён вручную'), 'свой курс пересчитывает: ' + $('ef-preview').textContent + ' | ' + $('ef-rate-hint').textContent);
await $('expense-form').fireAsync('submit');
let exps = await storage.getTripExpenses();
ok(exps.length === 1 && exps[0].amount === 45 && exps[0].rate === 4.5 && exps[0].amount_base === 202.5 && exps[0].trip_id === saved[0].id, 'расход сохранён с курсом и суммой в злотых');
ok($('trips-screen-trip').hidden === false && $('trip-total').textContent.includes('202,5'), 'итог поездки обновился: ' + $('trip-total').textContent);
ok($('trip-expenses').children.length === 1 && $('trip-expenses').children[0].textContent.includes('45') && $('trip-expenses').children[0].textContent.includes('= 202,5'), 'в списке расход в евро и в злотых');
ok($('trip-categories').children.length === 1 && $('trip-categories-block').hidden === false, 'появилась разбивка по категориям');

// 4. Расход в злотых
$('expense-new').fire('click');
ok($('ef-category').value === String(eating.id), 'категория прошлого расхода предложена снова');
$('ef-currency').value = 'PLN'; $('ef-currency').fire('change');
ok($('field-ef-rate').hidden === true, 'для злотых курс не нужен');
$('ef-amount').value = '100'; $('ef-date').value = '2026-10-14';
const lodging = (await storage.getCategories('travel')).find((c) => c.name === 'Жильё');
$('ef-category').value = String(lodging.id);
await $('expense-form').fireAsync('submit');
exps = await storage.getTripExpenses();
ok(exps.length === 2 && exps[1].amount_base === 100 && exps[1].rate === 1, 'расход в злотых: курс 1');
ok($('trip-total').textContent.includes('302,5') && $('trip-categories').children.length === 2, 'итог 302,5 и две категории: ' + $('trip-total').textContent);
ok($('trips-list').children[0].textContent.includes('Берлин') && $('trips-note').textContent.includes('302,5'), 'в списке поездок видна сумма');

// 5. Ошибки в форме расхода
$('expense-new').fire('click');
$('ef-currency').value = 'USD'; $('ef-currency').fire('change');
ok($('ef-rate').value === '' && $('ef-rate-hint').textContent === 'Введите курс самостоятельно', 'для новой валюты курса нет: просит ввести');
$('ef-amount').value = '10';
await $('expense-form').fireAsync('submit');
ok($('error-ef-rate').textContent !== '' && (await storage.getTripExpenses()).length === 2, 'без курса не сохраняется');
$('ef-cancel').fire('click');
ok($('trips-screen-trip').hidden === false, 'Отмена возвращает в поездку');

// 6. Правка и удаление расхода
$('trip-expenses').children[0].fire('click'); // новые сверху: расход в злотых от 14.10
ok($('expense-form').hidden === false && $('ef-delete').hidden === false && $('ef-amount').value === '100', 'расход открылся на изменение');
$('ef-amount').value = '120';
await $('expense-form').fireAsync('submit');
exps = await storage.getTripExpenses();
ok(exps.length === 2 && exps.some((e) => e.amount === 120 && e.amount_base === 120), 'изменение перезаписало, а не добавило');
$('trip-expenses').children[0].fire('click');
confirmAnswer = false; await $('ef-delete').fireAsync('click');
ok((await storage.getTripExpenses()).length === 2, 'отказ в подтверждении ничего не удаляет');
confirmAnswer = true; await $('ef-delete').fireAsync('click');
ok((await storage.getTripExpenses()).length === 1 && $('trip-total').textContent.includes('202,5'), 'удаление расхода и пересчёт итога');

// 7. Изменение поездки: курс в новых расходах, старые не пересчитываются
$('trip-edit').fire('click');
ok($('tf-delete').hidden === false && $('tf-name').value === 'Берлин' && $('tf-rate').value === '4,32', 'поездка открылась на изменение');
$('tf-rate').value = '4,4'; await $('trip-form').fireAsync('submit');
ok((await storage.getTripExpenses())[0].rate === 4.5 && (await storage.getTrips())[0].rate === 4.4, 'курс поездки изменён, старый расход не тронут');

// 8. Резервная копия и возврат
const data = trips.getTripsData();
const backup = JSON.parse(JSON.stringify(buildBackup([{ id: 100, section: 'car', name: 'Топливо', kind: 'fuel' }, ...(await storage.getCategories('travel'))], [], new Date(), data)));
const check = validateBackup(backup, { requiredSection: 'car' });
ok(check.ok && check.summary.trips === 1 && check.summary.tripExpenses === 1, 'копия с поездками проходит проверку: ' + check.errors.join());
await storage.saveSnapshot('тест', 'safety');
const snap = (await storage.getSnapshots())[0];
ok(snap.counts.trips === 1 && snap.counts.tripExpenses === 1 && snap.data.trips.length === 1, 'автокопия содержит поездки');
await storage.replaceAllData({ categories: backup.categories, records: [], trips: [], tripExpenses: [] });
await trips.refreshTrips();
ok((await storage.getTrips()).length === 0 && $('trips-screen-list').hidden === false, 'после замены данных поездок нет, экран вернулся к списку');
await storage.replaceAllData(snap.data);
await trips.refreshTrips();
ok((await storage.getTrips()).length === 1 && (await storage.getTripExpenses()).length === 1, 'возврат из автокопии вернул поездки');

// 9. Копия старого формата (без поездок) заменяет данные и не ломается
await storage.replaceAllData({ categories: backup.categories, records: [] });
ok((await storage.getTrips()).length === 0, 'копия без полей поездок -> пусто, без ошибок');
await storage.replaceAllData(snap.data);
await trips.refreshTrips();

// 9a. Расход поездки открывают из другого места («Аналитика»): после изменения, отмены и удаления возвращаемся туда
const outsideId = (await storage.getTripExpenses())[0].id;
let outsideBack = 0;
const outsideDone = () => { outsideBack++; };
ok(trips.editTripExpense(outsideId, outsideDone) === true && $('trip-form').hidden === true && $('expense-form').hidden === false && $('ef-delete').hidden === false, 'расход поездки открылся на изменение из другого места');
$('ef-amount').value = '';
await $('expense-form').fireAsync('submit');
ok(outsideBack === 0 && $('error-ef-amount').textContent !== '', 'при ошибке в форме возврата нет, расход остаётся открытым');
$('ef-amount').value = '12,5';
await $('expense-form').fireAsync('submit');
ok(outsideBack === 1 && (await storage.getTripExpenses())[0].amount === 12.5 && $('trips-screen-trip').hidden === false, 'после сохранения вернулись (один раз), поездка показана');
trips.editTripExpense(outsideId, outsideDone);
$('ef-cancel').fire('click');
ok(outsideBack === 2 && $('trips-screen-trip').hidden === false, 'отмена тоже возвращает');
trips.editTripExpense(outsideId, outsideDone);
confirmAnswer = false; await $('ef-delete').fireAsync('click'); confirmAnswer = true;
ok(outsideBack === 2 && (await storage.getTripExpenses()).length === 1, 'отказ в подтверждении удаления никуда не возвращает и ничего не удаляет');
ok(trips.editTripExpense(99999, outsideDone) === false && outsideBack === 2, 'несуществующий расход не открывается, возврата нет');
// из самой поездки возврат «наружу» не нужен
$('trip-expenses').children[0].fire('click');
$('ef-amount').value = '13';
await $('expense-form').fireAsync('submit');
ok(outsideBack === 2, 'расход, открытый из поездки, наружу не возвращает');
// удаление
trips.editTripExpense(outsideId, outsideDone);
await $('ef-delete').fireAsync('click');
ok(outsideBack === 3 && (await storage.getTripExpenses()).length === 0, 'удаление возвращает и удаляет расход');
// расход вернули для дальнейших проверок
$('expense-new').fire('click');
$('ef-amount').value = '10'; $('ef-category').value = String((await storage.getCategories('travel'))[0].id);
await $('expense-form').fireAsync('submit');
ok((await storage.getTripExpenses()).length === 1, 'расход создан заново для следующих проверок');

// 10. Удаление поездки
$('trips-list').children[0].fire('click');
ok($('trip-title').textContent === 'Берлин', 'поездка открывается из списка');
$('trip-edit').fire('click');
const snapsBefore = (await storage.getSnapshots()).length;
await $('tf-delete').fireAsync('click');
ok((await storage.getTrips()).length === 0 && (await storage.getTripExpenses()).length === 0, 'поездка и её расходы удалены');
ok((await storage.getSnapshots()).length === snapsBefore + 1, 'перед удалением поездки сделана автокопия');
ok($('trips-screen-list').hidden === false && $('trips-list').children[0].className === 'empty', 'после удаления — пустой список');

console.log(failed ? `Провалено ${failed} из ${total}` : `Проверок сценария поездок: ${total} из ${total} пройдено`);
process.exit(failed ? 1 : 0);
