// ui.js — всё, что связано с экраном. Здесь нет работы с базой и правил проверки:
// только показать данные и считать то, что ввёл пользователь.
import { BASE_CURRENCY, CURRENCIES } from './defaults.js';
import { formatNumberInput } from './logic.js';
import { initComment, syncComment } from './autogrow.js';

const $ = (id) => document.getElementById(id);
// Порядок = порядок полей на экране (курсор встанет на первое неверное)
const FIELD_IDS = ['date', 'category', 'mileage', 'amount', 'rate', 'liters', 'comment'];

const formatNumber = (n) => n.toLocaleString('ru-RU');
const formatDate = (iso) => iso.split('-').reverse().join('.'); // 2026-03-01 -> 01.03.2026
const formatRate = (rate) => String(rate).replace('.', ','); // 3.9 -> 3,9
const symbolOf = (code) => CURRENCIES.find((c) => c.code === code)?.symbol ?? code;

// Сумма с символом валюты, например "3200 zł". Взята польская локаль, чтобы злотый
// выводился как "zł" и стоял после числа. Старые записи без валюты считаем злотыми.
function formatMoney(amount, currency = BASE_CURRENCY) {
  try {
    return new Intl.NumberFormat('pl-PL', {
      style: 'currency',
      currency,
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${formatNumber(amount)} ${currency}`; // на случай неизвестного кода валюты
  }
}

import { lockAxis, swipeDirection, neighborTab } from './swipe.js';

// ---------- Переключатель вкладок: Расходы, Автомобиль, Поездки, Аналитика ----------
// Порядок ключей = порядок страниц при свайпе. У «Автомобиля» две страницы (ввод и журнал) и одна иконка,
// поэтому у обеих страниц общая кнопка tab-entry.
const TABS = {
  daily: ['tab-daily', 'view-daily'],
  entry: ['tab-entry', 'view-entry'],
  history: ['tab-entry', 'view-history'],
  trips: ['tab-trips', 'view-trips'],
  stats: ['tab-stats', 'view-stats'],
};

let currentTab = 'daily'; // приложение открывается на «Расходах»
let lastCarPage = 'entry'; // какая страница «Автомобиля» была открыта последней: иконка возвращает на неё
let editingNow = false;

// Заголовок страницы: у поездок, расходов и аналитики свой, и строки про пробег там нет
const TAB_TITLES = { trips: 'Путешествия', daily: 'Расходы', stats: 'Аналитика' };
function updateHeader() {
  const title = TAB_TITLES[currentTab];
  $('app-title').textContent = title ?? 'Автомобиль';
  $('header-mileage').hidden = title !== undefined;
}

// Значок камеры (фото чека) нужен только на вкладке "Ввод" и только для новой записи
function updateCameraVisibility() {
  const el = $('receipt-camera');
  if (el) el.hidden = currentTab !== 'entry' || editingNow;
}

// ---- Анимация переключения: оба экрана едут рядом, как страницы (стили .page-* и #panels.sliding в style.css) ----
const SLIDE_MS = 340; // должно совпадать с длительностью в style.css
const PAGE_CLASSES = ['page-in-forward', 'page-in-back', 'page-out-forward', 'page-out-back'];
let finishSlide = null; // функция, мгновенно завершающая идущую анимацию (null, если анимации нет)

const prefersReducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// Запустить показ: старая панель уезжает, новая въезжает. scrollY — где была прокрутка до сброса наверх
function slidePanels(oldPanel, newPanel, forward, scrollY) {
  const box = $('panels');
  oldPanel.hidden = false; // старая панель остаётся видимой до конца анимации
  // Прокрутку сбрасываем наверх, а уходящая панель сдвигается вверх на столько же, чтобы не «прыгнуть»
  oldPanel.style.marginTop = `-${scrollY}px`;
  box.classList.add('sliding');
  oldPanel.classList.add(forward ? 'page-out-forward' : 'page-out-back');
  newPanel.classList.add(forward ? 'page-in-forward' : 'page-in-back');

  let timer = null;
  const finish = () => {
    clearTimeout(timer);
    newPanel.removeEventListener('animationend', onEnd);
    oldPanel.hidden = true;
    oldPanel.style.marginTop = '';
    oldPanel.classList.remove(...PAGE_CLASSES);
    newPanel.classList.remove(...PAGE_CLASSES);
    box.classList.remove('sliding');
    finishSlide = null;
  };
  const onEnd = (event) => { if (event.target === newPanel) finish(); }; // анимации вложенных элементов не в счёт
  newPanel.addEventListener('animationend', onEnd);
  timer = setTimeout(finish, SLIDE_MS + 110); // страховка: если animationend не придёт, экран не зависнет
  finishSlide = finish;
}

// Подписка на смену вкладки: нужна, чтобы обновлять статистику, когда на неё переходят
const tabListeners = [];
export function onTabChange(callback) {
  tabListeners.push(callback);
}

// Показать вкладку: 'entry' | 'history' | 'stats' | 'trips' | 'daily'
export function showTab(name) {
  const keys = Object.keys(TABS);
  const previous = currentTab;
  const changed = name !== previous;
  const forward = keys.indexOf(name) > keys.indexOf(previous);
  const scrollY = Math.round(window.scrollY || 0);
  // Анимируем только настоящую смену вкладки на главном экране и только если движение не отключено в системе
  const animate = changed && !$('screen-main').hidden && !prefersReducedMotion();

  if (changed && finishSlide) finishSlide(); // быстрое повторное переключение: прежняя анимация завершается сразу
  if (changed) window.scrollTo(0, 0); // новая вкладка открывается сверху
  currentTab = name;
  updateCameraVisibility();
  updateReminderVisibility();
  updateHeader();
  if (name !== 'entry') showErrors({}); // красные подсказки не должны «залипать» после ухода с вкладки
  if (name === 'entry' || name === 'history') lastCarPage = name;
  for (const [key, [, panelId]] of Object.entries(TABS)) {
    if (!changed && finishSlide) continue; // повторный вызов для той же вкладки не должен ломать идущую анимацию
    $(panelId).hidden = key !== name;
  }
  // Иконка подсвечена, если открыта любая из её страниц
  for (const tabId of new Set(Object.values(TABS).map(([id]) => id))) {
    const pages = Object.keys(TABS).filter((key) => TABS[key][0] === tabId);
    $(tabId).setAttribute('aria-selected', String(pages.includes(name)));
  }
  if (animate) slidePanels($(TABS[previous][1]), $(TABS[name][1]), forward, scrollY);
  if (changed) for (const listener of tabListeners) listener(name);
}

// Свайп пальцем по экрану влево/вправо переключает страницы (порядок: Расходы, Ввод, Журнал, Поездки, Аналитика).
// Слушаем весь экран, а не только блок с содержимым: иначе пустое место под коротким экраном не реагирует.
// Экран переключается, как только палец прошёл достаточно по горизонтали, не дожидаясь, пока его отпустят.
// Не срабатывает, если палец начал движение на поле, где вы сейчас печатаете (там жест двигает курсор),
// у края экрана или двумя пальцами. Остальные поля свайп не блокируют: они растянуты на всю строку формы.
// Кнопки «Назад» вложенных экранов, от самого глубокого: свайп вправо нажимает первую видимую
const BACK_BUTTONS = ['settings-back', 'category-back', 'trip-filter-reset', 'trip-back'];
const visibleBack = () => BACK_BUTTONS.map((id) => $(id)).find((el) => el?.getClientRects?.().length > 0);

export function initTabSwipe() {
  let gesture = null; // { x, y, time, axis: null | 'x', done } пока палец на экране

  const startOf = (g, dx) => (g.back && dx > 0 ? Math.max(g.x, 20) : g.x);

  const switchTo = (direction) => {
    if (direction === 'prev' && gesture.back) {
      gesture.done = true;
      gesture.back.click();
      return;
    }
    if ($('screen-main').hidden) return; // в настройках и категории вкладки не переключаются
    const target = direction && neighborTab(Object.keys(TABS), currentTab, direction);
    if (target) {
      gesture.done = true; // одно касание — одно переключение
      showTab(target);
    }
  };

  document.addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    const active = document.activeElement;
    const onActiveField = Boolean(active?.matches?.('input, textarea')) && active.contains(event.target);
    const back = visibleBack();
    const blocked = ($('screen-main').hidden && !back) || event.touches.length > 1 || onActiveField || event.target.closest?.('[data-no-swipe]');
    gesture = blocked ? null : { x: touch.clientX, y: touch.clientY, time: Date.now(), axis: null, done: false, back };
  }, { passive: true });

  document.addEventListener('touchmove', (event) => {
    if (!gesture || gesture.done) return;
    const touch = event.touches[0];
    const dx = touch.clientX - gesture.x;
    const dy = touch.clientY - gesture.y;
    gesture.axis ??= lockAxis(dx, dy);
    if (gesture.axis === 'y') {
      gesture = null; // это прокрутка
      return;
    }
    if (gesture.axis === 'x') {
      switchTo(swipeDirection({ dx, ms: Date.now() - gesture.time, startX: startOf(gesture, dx), screenWidth: window.innerWidth }));
    }
  }, { passive: true });

  document.addEventListener('touchend', (event) => {
    if (gesture && !gesture.done && gesture.axis === 'x') {
      const touch = event.changedTouches[0];
      switchTo(swipeDirection({
        dx: touch.clientX - gesture.x,
        ms: Date.now() - gesture.time,
        startX: startOf(gesture, touch.clientX - gesture.x),
        screenWidth: window.innerWidth,
        released: true, // палец отпущен: засчитываем и быстрый короткий щелчок
      }));
    }
    gesture = null;
  }, { passive: true });

  document.addEventListener('touchcancel', () => { gesture = null; }, { passive: true });
}

// Пока открыта клавиатура, нижняя панель прячется: иначе на iPhone она может всплыть над клавиатурой и закрыть поля
export function initTabBarKeyboardHiding() {
  const bar = $('tabbar');
  const update = () => {
    const el = document.activeElement;
    const typing = Boolean(el) && el.matches('input:not([type="file"]):not([type="checkbox"]):not([type="radio"]), textarea, select');
    bar.classList.toggle('tabbar--hidden', typing);
  };
  document.addEventListener('focusin', update);
  document.addEventListener('focusout', () => setTimeout(update, 0)); // фокус может сразу перейти в другое поле
}

export function initTabs() {
  for (const tabId of new Set(Object.values(TABS).map(([id]) => id))) {
    const pages = Object.keys(TABS).filter((key) => TABS[key][0] === tabId);
    $(tabId).addEventListener('click', () => {
      if (pages.includes(currentTab)) return; // уже на этой иконке
      showTab(pages.includes(lastCarPage) ? lastCarPage : pages[0]); // у «Автомобиля» — на последнюю открытую страницу
    });
  }
  // Переключатель «Ввод / Журнал» вверху обеих страниц автомобиля
  for (const prefix of ['cv-entry', 'cv-history']) {
    $(prefix + '-input').addEventListener('click', () => showTab('entry'));
    $(prefix + '-journal').addEventListener('click', () => showTab('history'));
  }
  showTab(currentTab); // выставить заголовок, камеру и напоминание под стартовую вкладку
}

// ---------- Форма ----------
// selectedId — какую категорию оставить выбранной (если она есть в списке)
export function fillCategories(categories, selectedId = null) {
  $('category').replaceChildren(
    ...categories.map((c) => {
      const option = document.createElement('option');
      option.value = String(c.id);
      option.textContent = c.name;
      return option;
    }),
  );
  if (selectedId !== null && categories.some((c) => c.id === selectedId)) {
    $('category').value = String(selectedId);
  }
}

export function fillCurrencies() {
  $('currency').replaceChildren(
    ...CURRENCIES.map((c) => {
      const option = document.createElement('option');
      option.value = c.code;
      option.textContent = c.code;
      option.title = c.name;
      return option;
    }),
  );
  $('currency').value = BASE_CURRENCY;
}

// Выбор валюты показываем только в разделах с мультивалютностью
// Если выбора нет, после суммы просто показываем символ базовой валюты (zł)
export function setFormTrip(trip) {
  $('trip-banner').hidden = !trip;
  $('trip-banner-text').textContent = trip ? `Заправка в поездке «${trip.name}»` : '';
  $('category').disabled = Boolean(trip); // заправка поездки всегда «Топливо»
  $('currency').value = trip?.currency ?? BASE_CURRENCY;
  if (!trip) { setRate(null); showRateField(null); }
}

export function selectCategory(id) {
  $('category').value = String(id);
}

export function setCurrencyEnabled(enabled) {
  $('currency').hidden = !enabled;
  const unit = $('amount-unit');
  unit.hidden = enabled;
  unit.textContent = symbolOf(BASE_CURRENCY);
}

// Деление на разряды прямо во время ввода: 100500 -> 100 500
// Курсор возвращаем на то же место, чтобы можно было править число посередине.
export function attachNumberFormat(id, options) {
  const input = $(id);
  const significant = options.decimals === 0 ? /[^\d]/g : /[^\d.,]/g; // что считаем "значащим"
  input.addEventListener('input', () => {
    const before = input.value;
    const caret = input.selectionStart ?? before.length;
    const formatted = formatNumberInput(before, options);
    if (formatted === before) return;

    const count = before.slice(0, caret).replace(significant, '').length; // цифры слева от курсора
    input.value = formatted;

    let pos = 0;
    let seen = 0;
    while (pos < formatted.length && seen < count) {
      if (/[\d,]/.test(formatted[pos])) seen++;
      pos++;
    }
    input.setSelectionRange(pos, pos);
  });
}

// Вызывать до onFormChange, чтобы остальной код видел уже отформатированное значение
export function initNumberFormatting() {
  attachNumberFormat('mileage', { decimals: 0 });
  attachNumberFormat('amount', { decimals: 2 });
  attachNumberFormat('liters', { decimals: 2 });
}

export function setDate(isoDate) {
  $('date').value = isoDate;
  $('date').max = isoDate; // в календаре нельзя выбрать будущее
}

// Что сейчас введено в форме (всё как текст, проверит logic.js)
export function readForm() {
  return {
    date: $('date').value,
    categoryId: Number($('category').value),
    mileage: $('mileage').value,
    amount: $('amount').value,
    currency: $('currency').value,
    rate: $('rate').value,
    liters: $('liters').value,
    comment: $('comment').value,
  };
}

// Топливо -> показываем литры, остальные категории -> комментарий
export function showCategoryFields(category) {
  const isFuel = category?.kind === 'fuel';
  $('field-liters').hidden = !isFuel;
  $('field-comment').hidden = isFuel;
}

// Подсказка под полем пробега и зелёная метка "+500 км" рядом с названием поля
// placeholder — число, которое серым стоит в пустом поле (null — просто 0)
// В самом поле всегда серый «0» (placeholder задан в index.html); прошлый пробег показывает hint под полем
export function showMileageInfo({ hint, delta }) {
  $('mileage-hint').textContent = hint;
  const el = $('mileage-delta');
  if (delta === null || delta === undefined) {
    el.hidden = true;
    return;
  }
  const sign = delta > 0 ? 'plus' : delta < 0 ? 'minus' : 'zero';
  const prefix = delta > 0 ? '+' : delta < 0 ? '−' : '';
  el.textContent = `${prefix}${formatNumber(Math.abs(delta))} км`;
  el.dataset.sign = sign;
  el.hidden = false;
}

// ---------- Курс ----------

// currency — код валюты, для которой нужен курс; null — скрыть строку курса
export function showRateField(currency) {
  $('field-rate').hidden = !currency;
  if (!currency) return;
  $('rate-label').textContent = `Курс к ${symbolOf(BASE_CURRENCY)}`;
  $('rate').placeholder = `за 1 ${currency}`;
}

// Подсказки под полем курса.
//   last    — { rate, date } последнего курса этой валюты или null
//   stale   — true, если последний курс давно не обновлялся
//   preview — { amount, converted } для строки "100 USD ≈ 390 zł" или null
export function showRateInfo({ currency, last, stale, preview }) {
  let hint;
  if (!last) {
    hint = `Это первая запись в ${currency}. Сколько ${symbolOf(BASE_CURRENCY)} стоит 1 ${currency}?`;
  } else if (stale) {
    hint = `Последний курс ${formatRate(last.rate)} от ${formatDate(last.date)}. Он мог устареть, проверьте.`;
  } else {
    hint = `Последний курс: ${formatRate(last.rate)} (${formatDate(last.date)})`;
  }
  $('rate-hint').textContent = hint;
  $('rate-preview').textContent = preview
    ? `${formatMoney(preview.amount, currency)} ≈ ${formatMoney(preview.converted, BASE_CURRENCY)}`
    : '';
}

// Записать курс в поле (null — очистить)
export function setRate(rate) {
  $('rate').value = rate == null ? '' : formatRate(rate);
}

// errors — объект { поле: 'текст' } из validateRecord. Пустой объект убирает все ошибки.
export function showErrors(errors) {
  for (const id of FIELD_IDS) {
    const message = errors[id] ?? '';
    $('error-' + id).textContent = message;
    $(id).setAttribute('aria-invalid', message ? 'true' : 'false');
  }
  const firstInvalid = FIELD_IDS.find((id) => errors[id]);
  if (firstInvalid) $(firstInvalid).focus();
  refreshDiscard();
}

// Красная подсказка поля исчезает, как только в нём что-то изменили; смена даты, категории или валюты убирает все
export function initErrorClearing() {
  for (const id of FIELD_IDS) {
    $(id).addEventListener('input', () => {
      $('error-' + id).textContent = '';
      $(id).setAttribute('aria-invalid', 'false');
      refreshDiscard();
    });
  }
  for (const id of ['date', 'category', 'currency']) $(id).addEventListener('change', () => showErrors({}));
}

// Ничего не введено: обязательные поля пусты (дата и категория всегда заполнены по умолчанию)
export function isFormUntouched() {
  return ['mileage', 'amount', 'liters', 'comment'].every((id) => $(id).value.trim() === '');
}

// Подсказка вместо красных ошибок; курсор в первое пустое поле
export function focusField(id) {
  $(id).focus();
}

// После сохранения: дату, категорию, валюту и курс оставляем, остальное очищаем
export function resetAfterSave() {
  for (const id of ['mileage', 'amount', 'liters', 'comment']) $(id).value = '';
  syncComment('comment');
  showErrors({});
  refreshDiscard();
}

// Красный кружок «отменить ввод»: виден, пока в форме что-то введено или идёт работа с чеком.
// При изменении существующей записи он не нужен: там есть своя кнопка «Отмена».
function refreshDiscard() {
  const typed = ['mileage', 'amount', 'liters', 'comment'].some((id) => $(id).value.trim() !== '');
  const receiptActive = !$('receipt-status').hidden; // идёт чтение фото или показана заметка о чеке
  const hasErrors = FIELD_IDS.some((id) => $('error-' + id).textContent !== ''); // крестик убирает и красные подсказки
  $('discard').hidden = editingNow || !(typed || receiptActive || hasErrors);
}
export function onDiscard(callback) {
  $('discard').addEventListener('click', callback);
  for (const id of ['mileage', 'amount', 'liters', 'comment']) $(id).addEventListener('input', refreshDiscard);
  initComment('comment');
  // Заметка о чеке скрывается и показывается в receipt-view.js; следим за ней, чтобы не связывать модули
  new MutationObserver(refreshDiscard).observe($('receipt-status'), { attributes: true, attributeFilter: ['hidden'] });
  refreshDiscard();
}

export function setSaving(isSaving) {
  $('save').disabled = isSaving;
}

// Обработчики событий (их передаёт app.js)
export function onFormChange(callback) {
  for (const id of ['date', 'category', 'mileage', 'amount', 'rate']) {
    $(id).addEventListener('input', callback);
  }
}
export function onCurrencyChange(callback) {
  $('currency').addEventListener('change', callback);
}
export function onSubmit(callback) {
  $('entry-form').addEventListener('submit', (event) => {
    event.preventDefault(); // не перезагружать страницу
    callback();
  });
}

// ---------- Заголовок: общий пробег ----------

// Подпись под заголовком: последний введённый пробег
export function renderStats({ lastMileage }) {
  $('header-mileage').textContent =
    lastMileage == null ? '' : `Последний пробег: ${formatNumber(lastMileage)} км`;
}

// ---------- Уведомления ----------
let toastTimer;
// action: { label, onClick } — необязательная кнопка в сообщении (например "Изменить"); тогда сообщение висит дольше
export function showToast(message, action = null) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.toggle('has-action', Boolean(action));
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      toast.classList.remove('show');
      action.onClick();
    });
    toast.append(button);
  }
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), action ? 6000 : 2500);
}

export function showFatalError(message) {
  const banner = $('app-error');
  banner.textContent = message;
  banner.hidden = false;
}

// ---------- Редактирование и удаление ----------

// Загрузить запись в форму
export function fillForm(record) {
  $('date').value = record.date;
  $('category').value = String(record.category_id);
  $('mileage').value = formatNumberInput(String(record.mileage), { decimals: 0 });
  $('amount').value = formatNumberInput(formatRate(record.amount), { decimals: 2 });
  $('currency').value = record.currency ?? BASE_CURRENCY;
  setRate(record.currency && record.currency !== BASE_CURRENCY ? record.rate : null);
  $('liters').value = record.liters != null ? formatNumberInput(formatRate(record.liters), { decimals: 2 }) : '';
  $('comment').value = record.comment ?? '';
  syncComment('comment');
  showErrors({});
  window.scrollTo({ top: 0, behavior: 'smooth' }); // форма наверху, поднимаем экран к ней
}

// record — запись, которую редактируем; null — обычный режим добавления
export function setEditMode(record) {
  const editing = record !== null;
  editingNow = editing; // заполнять из чека можно только новую запись
  updateCameraVisibility();
  refreshDiscard();
  $('edit-banner').hidden = !editing;
  if (editing) $('edit-banner').textContent = `Редактирование записи от ${formatDate(record.date)}`;
  $('cancel-edit').hidden = !editing;
  $('delete').hidden = !editing;
  $('save').textContent = editing ? 'Сохранить изменения' : 'Сохранить';
}

export function confirmAction(message) {
  return window.confirm(message);
}

export function onCancelEdit(callback) {
  $('cancel-edit').addEventListener('click', callback);
}
export function onDelete(callback) {
  $('delete').addEventListener('click', callback);
}

// ---------- Экраны ----------
export function showScreen(name) {
  $('screen-main').hidden = name !== 'main';
  $('screen-settings').hidden = name !== 'settings';
  $('screen-category').hidden = name !== 'category';
  window.scrollTo(0, 0);
}
export function onOpenSettings(callback) {
  $('open-settings').addEventListener('click', callback);
}
export function onCloseSettings(callback) {
  $('settings-back').addEventListener('click', callback);
}

// ---------- Категории в настройках ----------
const KIND_LABELS = { fuel: 'Топливо', regular: 'Обычная' };
const CATEGORY_FIELDS = ['name', 'kind'];

export function renderCategoryList(categories, { selectedId = null, onSelect, showKind = true }) {
  const list = $('categories-list');
  list.replaceChildren();

  for (const c of categories) {
    const li = document.createElement('li');
    if (c.archived) li.classList.add('archived');

    const left = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = c.name;
    left.append(title);
    if (c.archived) {
      const sub = document.createElement('div');
      sub.className = 'sub';
      sub.textContent = 'Скрыта';
      left.append(sub);
    }

    const right = document.createElement('div');
    right.className = 'sub';
    right.textContent = showKind ? (KIND_LABELS[c.kind] ?? '') : '';

    li.append(left, right);
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    li.addEventListener('click', () => onSelect(c));
    li.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSelect(c);
      }
    });
    if (c.id === selectedId) li.setAttribute('aria-current', 'true');
    list.append(li);
  }
}

// category — редактируемая категория или null (новая)
// showKind — показывать выбор типа (только у автомобиля); placeholder — подсказка в поле названия;
// maxLength — предел длины названия; nameHint — пояснение под полем (например, про плитки), пусто — не показывать
// locked   — тип менять нельзя (у категории есть записи)
// actionLabel — подпись красной кнопки ("Удалить категорию", "Скрыть категорию",
//               "Вернуть в список") или null, если кнопка не нужна
export function openCategoryEditor({ category, locked, actionLabel, showKind = true, placeholder = 'Например, Мойка', maxLength = 40, nameHint = '' }) {
  $('category-form').hidden = false;
  $('cat-kind-row').hidden = !showKind;
  $('cat-name').placeholder = placeholder;
  $('cat-name').maxLength = maxLength;
  $('cat-name-hint').textContent = nameHint;
  $('cat-name-hint').hidden = !nameHint;
  $('cat-banner').textContent = category ? 'Редактирование категории' : 'Новая категория';
  $('cat-name').value = category ? category.name : '';
  $('cat-kind').value = category ? category.kind : 'regular';
  $('cat-kind').disabled = locked;
  $('cat-kind-hint').textContent = locked
    ? 'Тип нельзя изменить: у категории уже есть записи.'
    : 'Топливо: в записи будут литры и подсказка пробега между заправками. Обычная: в записи будет комментарий.';
  $('cat-delete').hidden = !actionLabel;
  if (actionLabel) $('cat-delete').textContent = actionLabel;
  showCategoryErrors({});
  $('category-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
  if (!category) $('cat-name').focus({ preventScroll: true });
}

export function closeCategoryEditor() {
  $('category-form').hidden = true;
  showCategoryErrors({});
}

export function readCategoryForm() {
  return { name: $('cat-name').value, kind: $('cat-kind').value };
}

export function showCategoryErrors(errors) {
  for (const key of CATEGORY_FIELDS) {
    $('error-cat-' + key).textContent = errors[key] ?? '';
    $('cat-' + key).setAttribute('aria-invalid', errors[key] ? 'true' : 'false');
  }
  const first = CATEGORY_FIELDS.find((key) => errors[key]);
  if (first) $('cat-' + first).focus();
}

// Переключатель «Расходы / Автомобиль» над списком категорий: callback получает 'daily' или 'car'
export function onCategorySectionChange(callback) {
  $('catsec-daily').addEventListener('click', () => callback('daily'));
  $('catsec-car').addEventListener('click', () => callback('car'));
}
export function setCategorySection(section) {
  $('catsec-daily').setAttribute('aria-pressed', String(section === 'daily'));
  $('catsec-car').setAttribute('aria-pressed', String(section === 'car'));
}

export function onAddCategory(callback) {
  $('add-category').addEventListener('click', callback);
}
export function onCategorySubmit(callback) {
  $('category-form').addEventListener('submit', (event) => {
    event.preventDefault();
    callback();
  });
}
export function onCategoryCancel(callback) {
  $('cat-cancel').addEventListener('click', callback);
}
export function onCategoryAction(callback) {
  $('cat-delete').addEventListener('click', callback);
}

// ---------- Данные: копия, восстановление, CSV ----------

// Скачать файл (браузер сам предложит сохранить)
export function downloadFile(filename, content, mimeType) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function alertMessage(message) {
  window.alert(message);
}

// Строки под кнопками раздела "Данные": когда была копия, защищено ли хранилище
export function setDataStatus({ lastBackupIso, changes, persisted }) {
  const lines = [];
  lines.push(
    lastBackupIso
      ? `Последняя копия: ${new Date(lastBackupIso).toLocaleDateString('ru-RU')}${changes > 0 ? `, изменений с тех пор: ${changes}` : ''}.`
      : 'Резервных копий ещё не было.',
  );
  if (persisted === true) lines.push('Защита хранилища: включена.');
  else if (persisted === false) lines.push('Защита хранилища: браузер не гарантирует сохранность данных, поэтому делайте копии.');
  lines.push('Копия (JSON) нужна, чтобы восстановить данные или перенести их на другое устройство. CSV открывается в Google Таблицах.');
  $('data-footer').textContent = lines.join('\n');
}

// Сохранить файл копии. На телефоне открывается окно "Поделиться" (там есть "Сохранить в Файлы"),
// на компьютере файл просто скачивается. Возвращает true, если копия сохранена,
// и false, если пользователь закрыл окно, ничего не выбрав.
// Вызывать нужно сразу по нажатию кнопки: телефон разрешает "Поделиться" только в ответ на касание.
export async function saveBackupFile(filename, content) {
  const isPhone = /Android|iPhone|iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1;
  if (isPhone && typeof File === 'function' && navigator.canShare) {
    const file = new File([content], filename, { type: 'application/json' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Резервная копия' });
        return true;
      } catch (err) {
        if (err.name === 'AbortError') return false;
        // другая ошибка: пробуем обычное скачивание
      }
    }
  }
  downloadFile(filename, content, 'application/json');
  return true;
}

// ---------- Напоминание о копии ----------
let reminderActive = false;

// Плашка видна только на вкладке «Ввод»; на остальных вкладках о копии напоминает красная точка на шестерёнке
function updateReminderVisibility() {
  const reminderTab = currentTab === 'entry' || currentTab === 'daily'; // напоминание о копии видно там, где вводят данные
  $('backup-reminder').hidden = !(reminderActive && reminderTab);
  const dot = !reminderActive || reminderTab ? false : true;
  $('settings-badge').hidden = !dot;
  $('open-settings').setAttribute('aria-label', dot ? 'Настройки. Нужна резервная копия' : 'Настройки');
}

export function showBackupReminder(reminder) {
  reminderActive = Boolean(reminder);
  if (!reminder) {
    updateReminderVisibility();
    return;
  }
  let text;
  if (reminder.reason === 'never') {
    text = 'Резервной копии ещё нет. Сохраните её, чтобы не потерять записи.';
  } else if (reminder.reason === 'changes') {
    text = `С последней копии накопилось изменений: ${reminder.changes}. Сохраните свежую копию.`;
  } else {
    text = `Последняя копия сделана ${reminder.days} ${plural(reminder.days, ['день', 'дня', 'дней'])} назад, изменений с тех пор: ${reminder.changes}.`;
  }
  $('backup-reminder-text').textContent = text;
  updateReminderVisibility();
}
export function onReminderSave(callback) {
  $('reminder-save').addEventListener('click', callback);
}
export function onReminderLater(callback) {
  $('reminder-later').addEventListener('click', callback);
}

// ---------- Автокопии внутри приложения ----------
export function formatDateTime(isoString) {
  return new Date(isoString).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
}

export function showSnapshots(snapshots, { onSelect }) {
  const list = $('snapshots-list');
  list.replaceChildren();

  if (snapshots.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Автокопий пока нет. Первая появится при первом изменении данных.';
    list.append(li);
  }
  for (const s of snapshots) {
    const li = document.createElement('li');
    const left = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = s.reason;
    const sub = document.createElement('div');
    sub.className = 'sub';
    sub.textContent = formatDateTime(s.createdAt);
    left.append(title, sub);

    const right = document.createElement('div');
    right.className = 'sub';
    right.textContent = `${s.counts.records} ${plural(s.counts.records, ['запись', 'записи', 'записей'])}`;

    li.append(left, right);
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    li.addEventListener('click', () => onSelect(s));
    li.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSelect(s);
      }
    });
    list.append(li);
  }

  const panel = $('snapshots-panel');
  const wasHidden = panel.hidden;
  panel.hidden = false;
  if (wasHidden) panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
export function closeSnapshots() {
  $('snapshots-panel').hidden = true;
}
export function onOpenSnapshots(callback) {
  $('open-snapshots').addEventListener('click', callback);
}
export function onCloseSnapshots(callback) {
  $('snapshots-close').addEventListener('click', callback);
}

export function onExportBackup(callback) {
  $('export-backup').addEventListener('click', callback);
}
export function onExportCsv(callback) {
  $('export-csv').addEventListener('click', callback);
}
// Кнопка "Восстановить" открывает выбор файла; callback получает выбранный файл
export function onRestoreFile(callback) {
  const input = $('restore-file');
  $('restore-backup').addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = ''; // чтобы тот же файл можно было выбрать повторно
    if (file) callback(file);
  });
}

// ---------- Импорт из CSV и очистка ----------

// "1 запись", "2 записи", "5 записей"
function plural(n, [one, few, many]) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

// Кнопка "Импорт из CSV" открывает выбор файла; callback получает выбранный файл
export function onImportFile(callback) {
  const input = $('import-file');
  $('import-csv').addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = '';
    if (file) callback(file);
  });
}

export function fillImportCategories(categories) {
  $('import-category').replaceChildren(
    ...categories.map((c) => {
      const option = document.createElement('option');
      option.value = String(c.id);
      option.textContent = c.name;
      return option;
    }),
  );
}
export function readImportCategory() {
  return $('import-category').value;
}

export function showImportPreview({ fileName, total, ready, duplicates, errorsCount, details }) {
  const form = $('import-form');
  const wasHidden = form.hidden;
  form.hidden = false;
  $('import-banner').textContent = `Импорт из файла «${fileName}»`;
  $('import-total').textContent = String(total);
  $('import-ready').textContent = String(ready);
  $('import-dups').textContent = String(duplicates);
  $('import-errors').textContent = String(errorsCount);
  $('import-details').textContent = details;
  $('import-confirm').textContent = ready > 0
    ? `Импортировать ${ready} ${plural(ready, ['запись', 'записи', 'записей'])}`
    : 'Нечего импортировать';
  $('import-confirm').disabled = ready === 0;
  if (wasHidden) form.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

export function closeImportPanel() {
  $('import-form').hidden = true;
}

export function onImportCategoryChange(callback) {
  $('import-category').addEventListener('change', callback);
}
export function onImportConfirm(callback) {
  $('import-form').addEventListener('submit', (event) => {
    event.preventDefault();
    callback();
  });
}
export function onImportCancel(callback) {
  $('import-cancel').addEventListener('click', callback);
}
export function onClearRecords(callback) {
  $('clear-records').addEventListener('click', callback);
}

// ---------- Заполнение формы из чека ----------

// Подставляет в форму то, что нашлось на чеке; пустые значения поля не трогают
export function applyReceiptToForm({ date, amount, liters, categoryId, comment }) {
  if (date) $('date').value = date;
  if (amount != null) $('amount').value = formatNumberInput(formatRate(amount), { decimals: 2 });
  if (categoryId != null && [...$('category').options].some((o) => o.value === String(categoryId))) {
    $('category').value = String(categoryId);
  }
  if (liters != null) $('liters').value = formatNumberInput(formatRate(liters), { decimals: 2 });
  if (comment && $('comment').value.trim() === '') { $('comment').value = comment; syncComment('comment'); }
  showErrors({});
  refreshDiscard();
}

export function focusMileage() {
  $('mileage').focus();
}

// ---------- Тема оформления ----------
// 'system' — как в системе, 'light' / 'dark' — выбрано вручную. Начальную тему без мигания ставит theme-init.js.
const THEME_KEY = 'theme';
const THEME_BG = { light: '#f2f2f7', dark: '#000000' }; // цвет строки состояния iPhone

function readThemeSetting() {
  try {
    const mode = localStorage.getItem(THEME_KEY);
    return mode === 'light' || mode === 'dark' ? mode : 'system';
  } catch {
    return 'system';
  }
}

function applyTheme(mode) {
  const root = document.documentElement;
  if (mode === 'system') delete root.dataset.theme;
  else root.dataset.theme = mode;
  try {
    if (mode === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, mode);
  } catch {
    // не удалось запомнить: тема применится, но после перезапуска вернётся системная
  }
  // Первая метка — для светлой системной темы, вторая — для тёмной; при ручном выборе обе одного цвета
  const [forLight, forDark] = document.querySelectorAll('meta[name="theme-color"]');
  forLight.content = mode === 'dark' ? THEME_BG.dark : THEME_BG.light;
  forDark.content = mode === 'light' ? THEME_BG.light : THEME_BG.dark;
}

export function initTheme() {
  const select = $('theme-select');
  select.value = readThemeSetting();
  applyTheme(select.value);
  select.addEventListener('change', () => applyTheme(select.value));
}
