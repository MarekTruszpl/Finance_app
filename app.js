import { formatDate } from './format.js';
// app.js — точка входа: соединяет данные (storage), логику (logic) и экран (ui).
import { DEFAULT_CATEGORIES, BASE_CURRENCY, SECTIONS } from './defaults.js';
import {
  getRecords, getAllRecords, saveRecord, deleteRecord,
  getCategories, saveCategory, deleteCategory, countCategoryUsage, seedCategoriesIfEmpty,
  getAllCategories, replaceAllData, getLastBackupAt, setLastBackupAt, addRecords, clearRecords,
  saveSnapshot, getSnapshots, requestPersistentStorage, getChangesSinceBackup, bumpChanges, resetChanges,
  getSnoozeUntil, setSnoozeUntil, getLastDailySnapshotDay, setLastDailySnapshotDay,
  getCostMode, setCostMode, getStatsScope, setStatsScope,
} from './storage.js';
import {
  today, parseNumber, validateRecord, validateCategory, getVisibleCategories,
  getLastMileage, getLastMileageForGroup, getFuelMileageInfo, getLastRate, convertToBase,
  daysSince, STALE_RATE_DAYS, describeMissingFields, buildBackup, validateBackup, buildCsv, getBackupReminder,
  TILE_NAME_MAX, TILE_WORD_MAX,
} from './logic.js';
import { prepareImport, describeImport } from './importer.js';
import { buildStatsModel, buildHistory, getHistoryOptions, categoryRecords } from './stats.js';
import { fillHistoryOptions, readHistorySelection, onHistoryChange, renderHistory } from './history-view.js';
import { parseReceipt } from './receipt.js';
import { recognizeReceipt, cancelRecognition, describeOcrError } from './ocr.js';
import {
  showReceiptStatus, setReceiptBusy, toggleReceiptDebug, onReceiptPhoto, onReceiptShowText,
} from './receipt-view.js';
import {
  renderStatsView, readStatsPeriod, onStatsPeriodChange, onMonthNav, onStatsScopeChange, setStatsScope as showStatsScope,
} from './stats-view.js';
import { buildGeneralItems, buildGeneralModel, categoryEntries, buildCategoryChart } from './stats-general.js';
import { renderGeneralView } from './stats-general-view.js';
import { renderCategoryDetail, onCategoryBack } from './category-detail-view.js';
import { initTrips, refreshTrips, getTripsData, getTripExpenseCount, getTripCategories, editTripExpense } from './trips-app.js';
import { initDaily, refreshDaily, getDailyData, getDailyExpenseCount, getDailyCategories, editDailyExpense } from './daily-app.js';
import * as ui from './ui.js';
import { nextService, serviceFromBackup, deadlines, buildCalendar } from './service.js';
import { getServiceSettings, setServiceSettings } from './storage.js';
import { tripFuelExpenses, unlinkTrip } from './trip-fuel.js';

const SECTION = 'car';
let formTrip = null; // поездка, к которой относится заправка в форме; null — обычная запись
const MULTI_CURRENCY = SECTIONS[SECTION].multiCurrency; // для автомобиля false: только злотые

let records = [];    // записи текущего раздела
let allRecords = []; // записи всех разделов (для поиска последнего курса)
let categories = []; // все категории раздела, включая скрытые
let editingId = null;         // id редактируемой записи; null — обычное добавление
let editReturnTab = 'entry';  // куда вернуться после изменения, удаления или отмены: в Журнал, если запись открыли оттуда;
                              // 'category' — в список расходов категории в «Аналитике»
let categoryEditor = null; // { id, used } пока открыт редактор категории; id = null для новой
let editorSection = 'car'; // чьи категории сейчас правим в настройках: 'car' или 'daily'
let editorCategories = []; // категории этого раздела (все, включая скрытые)
let pendingImport = null; // { text, fileName } выбранного CSV, пока открыт предпросмотр
let importResult = null;   // результат prepareImport для предпросмотра
let allCategories = [];   // категории всех разделов (для резервной копии и CSV)
let persisted = null;     // включено ли постоянное хранение: true / false / null (браузер не сообщает)
let snapshotsOpen = false; // открыт ли список автокопий
let statsMonth = null;    // выбранный на вкладке "Статистика" месяц ('2026-09'); null — текущий
let statsModel = null;    // последние показанные данные статистики (там же доступные соседние месяцы)
let costMode = getCostMode(); // стоимость 1000 км: без топлива или со всеми расходами
let statsItems = []; // все расходы в общем виде (для списка расходов категории в режимах «Все», «Поездки», «Расходы»)
let openedCategory = null; // категория, чей список расходов сейчас открыт (или был открыт перед правкой расхода)
let categoryScrollY = 0; // где была прокручена аналитика, когда открыли список расходов категории
let statsScope = getStatsScope(); // что показывает аналитика: 'all' (все), 'car', 'trips' или 'daily'
let ocrBusy = false;           // идёт распознавание фото чека
let lastReceiptText = '';     // текст последнего чека (только в памяти; показывается в настройках для проверки)

const findCategory = (id) => categories.find((c) => c.id === id);
const fmt = (n) => n.toLocaleString('ru-RU');

// ---------- Обновление главного экрана ----------

// Список категорий в форме: без скрытых (кроме категории редактируемой записи)
function refreshCategorySelect() {
  const editedRecord = records.find((r) => r.id === editingId);
  const keepId = editedRecord ? editedRecord.category_id : null;
  ui.fillCategories(getVisibleCategories(categories, keepId), ui.readForm().categoryId);
}

// Строка курса: видна только в мультивалютных разделах и для валюты, отличной от базовой
function refreshRateField() {
  const form = ui.readForm();
  if (!multiCurrency() || form.currency === BASE_CURRENCY) {
    ui.showRateField(null);
    return;
  }
  ui.showRateField(form.currency);

  const last = getLastRate(form.currency, allRecords);
  const amount = parseNumber(form.amount);
  const rate = parseNumber(form.rate);
  ui.showRateInfo({
    currency: form.currency,
    last,
    stale: last !== null && daysSince(last.date) > STALE_RATE_DAYS,
    preview: !Number.isNaN(amount) && !Number.isNaN(rate) && rate > 0
      ? { amount, converted: convertToBase(amount, rate) }
      : null,
  });
}

// Пересчитать поля формы, зависящие от категории, пробега и валюты
function refreshForm() {
  const form = ui.readForm();
  const category = findCategory(form.categoryId);
  ui.showCategoryFields(category);

  // Что показывать в поле "Пробег" (серым) и под ним:
  //   топливо          -> пробег прошлой заправки (+ зелёная метка прироста)
  //   остальные        -> последний пробег среди записей не по топливу
  // При редактировании саму запись не учитываем.
  const others = records.filter((r) => r.id !== editingId);
  const lastAll = getLastMileage(others);
  const lastNonFuel = getLastMileageForGroup(others, categories, { fuel: false });
  const fuelInfo = getFuelMileageInfo({ ...form, id: editingId ?? undefined }, category, records);

  if (lastAll === null) {
    ui.showMileageInfo({ hint: 'Первая запись станет точкой отсчёта пробега', delta: null });
  } else if (category?.kind === 'fuel') {
    if (fuelInfo) {
      ui.showMileageInfo({
        hint: `Прошлая заправка: ${fmt(fuelInfo.previous)} км`,
        delta: fuelInfo.delta,
      });
    } else {
      ui.showMileageInfo({
        hint: `Заправок ещё не было. Последний пробег: ${fmt(lastAll)} км`,
        delta: null,
      });
    }
  } else if (lastNonFuel !== null) {
    ui.showMileageInfo({
      hint: `Последний пробег: ${fmt(lastNonFuel)} км`,
      delta: null,
    });
  } else {
    ui.showMileageInfo({
      hint: `Последний пробег: ${fmt(lastAll)} км`,
      delta: null,
    });
  }
  refreshRateField();
}

// Загрузить записи из базы и обновить все экраны
async function reload() {
  allRecords = await getAllRecords();
  allCategories = await getAllCategories();
  records = await getRecords(SECTION);
  await refreshTrips(); // поездки и ежедневные расходы лежат в своих таблицах, но обновляются вместе со всем остальным
  await refreshDaily();
  ui.renderStats({ lastMileage: getLastMileage(records) });
  refreshStats();
  refreshHistory();
  refreshForm();
  refreshReminder();
  refreshDataStatus();
}

// ---------- Заправка в поездке ----------

function multiCurrency() { return MULTI_CURRENCY || formTrip !== null; }

function setFormTrip(trip) {
  formTrip = trip;
  ui.setFormTrip(trip);
  ui.setCurrencyEnabled(multiCurrency());
}

// Заправка из формы расхода поездки: проверяется и хранится как запись автомобиля.
// Возвращает ошибки по полям или null, если сохранено.
async function saveTripFuel(form, trip) {
  const fuel = getVisibleCategories(categories).find((c) => c.kind === 'fuel');
  if (!fuel) return { category: 'Нет категории топлива. Добавьте её в настройках.' };
  const result = validateRecord({ ...form, categoryId: fuel.id, section: SECTION, trip_id: trip.id }, fuel, records);
  if (!result.ok) return result.errors;
  await ensureDailySnapshot();
  await saveRecord(result.record);
  noteChange();
  await reload();
  return null;
}

async function unlinkTripFuel(tripId) {
  const linked = allRecords.filter((r) => r.trip_id === tripId);
  for (const record of unlinkTrip(linked, tripId)) await saveRecord(record);
  allRecords = await getAllRecords();
  records = await getRecords(SECTION);
}

// ---------- Режим редактирования записи ----------

function handleSelect(record) {
  cancelRecognition(); // при изменении записи фото чека не нужно
  showReceiptStatus('');
  editingId = record.id;
  refreshCategorySelect(); // чтобы скрытая категория этой записи была в списке
  setFormTrip(getTripsData().trips.find((t) => t.id === record.trip_id) ?? null);
  ui.fillForm(record);
  ui.setEditMode(record);
  refreshForm();
}

// goBack: вернуться на экран, откуда открыли запись (после "Сохранить", "Отмена" и "Удалить запись").
// Возвращает true, если запись открыли из списка категории: туда возвращаем вызывающий код, когда данные уже обновлены.
function exitEditMode({ goBack = false } = {}) {
  const toCategory = goBack && editReturnTab === 'category';
  editingId = null;
  ui.setEditMode(null);
  setFormTrip(null);
  ui.resetAfterSave(); // очистить поля
  ui.setDate(today());
  refreshCategorySelect();
  refreshForm();
  if (goBack && !toCategory) ui.showTab(editReturnTab);
  editReturnTab = 'entry';
  return toCategory;
}

// ---------- Действия с записями ----------

async function handleSave() {
  const form = ui.readForm();
  const category = findCategory(form.categoryId);
  const isEdit = editingId !== null;

  const input = {
    ...form,
    section: SECTION,
    currency: multiCurrency() ? form.currency : BASE_CURRENCY,
    trip_id: formTrip?.id,
  };
  if (isEdit) input.id = editingId; // запись с id перезапишет существующую

  const result = validateRecord(input, category, records);
  if (!result.ok) {
    // Форма пустая: одна подсказка вместо красных ошибок под каждым полем
    const missing = ui.isFormUntouched() ? describeMissingFields(result.errors) : null;
    if (missing) {
      ui.showErrors({});
      ui.showToast(missing);
      ui.focusField(Object.keys(result.errors)[0]);
    } else {
      ui.showErrors(result.errors);
    }
    return;
  }
  ui.showErrors({});

  ui.setSaving(true);
  try {
    await ensureDailySnapshot();
    const savedId = await saveRecord(result.record);
    noteChange();
    showReceiptStatus(''); // заметка о распознанном чеке больше не нужна
    const toCategory = isEdit ? exitEditMode({ goBack: true }) : false;
    if (!isEdit) { setFormTrip(null); ui.resetAfterSave(); }
    await reload();
    if (toCategory) reopenCategoryDetail();
    if (isEdit) ui.showToast('Изменения сохранены');
    else ui.showToast('Сохранено', { label: 'Изменить', onClick: () => editSavedRecord(savedId) });
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось сохранить. Подробности в консоли.');
  } finally {
    ui.setSaving(false);
  }
}

// Удаление записи (кнопка "Удалить запись" в форме изменения)
async function deleteRecordById(id, description) {
  const question = `Удалить запись${description ? ` ${description}` : ''}? Это действие нельзя отменить.`;
  if (!ui.confirmAction(question)) return;

  try {
    await ensureDailySnapshot();
    await deleteRecord(id);
    noteChange();
    const toCategory = editingId === id ? exitEditMode({ goBack: true }) : false; // удалили ту, что была открыта в форме
    await reload();
    if (toCategory) reopenCategoryDetail();
    ui.showToast('Запись удалена');
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось удалить. Подробности в консоли.');
  }
}

// Кнопка "Удалить запись" в форме редактирования
function handleDelete() {
  if (editingId !== null) deleteRecordById(editingId);
}

// Кнопка «Изменить» в сообщении «Сохранено»: открыть только что сохранённую запись (если не начат новый ввод)
function editSavedRecord(id) {
  if (!ui.isFormUntouched()) {
    ui.showToast('Сначала закончите или отмените ввод');
    return;
  }
  const record = records.find((r) => r.id === id);
  if (!record) return;
  editReturnTab = 'entry'; // открыли из сообщения «Сохранено»: после изменения остаёмся на «Вводе»
  ui.showTab('entry');
  handleSelect(record);
}

// Выбрали другую валюту: подставляем её последний курс (его можно изменить)
function handleCurrencyChange() {
  const { currency } = ui.readForm();
  const last = currency === BASE_CURRENCY ? null : getLastRate(currency, allRecords);
  ui.setRate(last ? last.rate : null);
  refreshForm();
}

// ---------- Настройки: категории ----------

// Особенности разделов в редакторе: тип «Топливо / Обычная» есть только у автомобиля
// У расходов название идёт на плитку одного размера, поэтому оно короче
const EDITOR_INFO = {
  car:   { showKind: true,  placeholder: 'Например, Мойка',   noun: 'Записи', maxLength: 40 },
  daily: {
    showKind: false, placeholder: 'Например, Питомцы', noun: 'Расходы', maxLength: TILE_NAME_MAX,
    nameHint: `Название будет на плитке, лучше покороче: до ${TILE_NAME_MAX} символов, каждое слово до ${TILE_WORD_MAX} букв.`,
  },
};

function renderCategorySettings() {
  ui.setCategorySection(editorSection);
  ui.renderCategoryList(editorCategories, {
    selectedId: categoryEditor?.id ?? null,
    onSelect: handleCategorySelect,
    showKind: EDITOR_INFO[editorSection].showKind,
  });
}

// Загрузить категории выбранного раздела. Список всех категорий для резервной копии обновляем тоже:
// иначе копия потеряла бы только что добавленную категорию, и её нельзя было бы восстановить.
async function loadEditorCategories() {
  editorCategories = await getCategories(editorSection);
  if (editorSection === 'car') categories = editorCategories;
  allCategories = await getAllCategories();
  renderCategorySettings();
}

// Расходы берут категории в свои плитки при загрузке: после правки обновляем нужный раздел
async function refreshAfterCategoryChange() {
  if (editorSection === 'daily') await refreshDaily();
}

async function handleCategorySectionChange(section) {
  if (section === editorSection) return;
  try {
    closeCategoryEditor();
    editorSection = section;
    await loadEditorCategories();
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось открыть категории.');
  }
}

function closeCategoryEditor() {
  categoryEditor = null;
  ui.closeCategoryEditor();
  renderCategorySettings();
}

async function openSettings() {
  closeCategoryEditor();
  ui.showScreen('settings');
  try {
    await loadEditorCategories(); // данные могли измениться (например, после восстановления копии)
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось загрузить категории.');
  }
}

function closeSettings() {
  closeCategoryEditor();
  refreshCategorySelect(); // категории могли измениться
  refreshForm();
  ui.showScreen('main');
}

function handleAddCategory() {
  categoryEditor = { id: null, used: 0 };
  ui.openCategoryEditor({ category: null, locked: false, actionLabel: null, ...EDITOR_INFO[editorSection] });
  renderCategorySettings();
}

async function handleCategorySelect(category) {
  try {
    const used = await countCategoryUsage(editorSection, category.id);
    categoryEditor = { id: category.id, used };
    ui.openCategoryEditor({
      category,
      locked: used > 0, // тип у категории с записями менять нельзя
      actionLabel: category.archived ? 'Вернуть в список' : used > 0 ? 'Скрыть категорию' : 'Удалить категорию',
      ...EDITOR_INFO[editorSection],
    });
    renderCategorySettings();
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось открыть категорию.');
  }
}

async function handleCategorySave() {
  if (!categoryEditor) return;
  const input = { ...ui.readCategoryForm(), section: editorSection };
  if (categoryEditor.id !== null) input.id = categoryEditor.id;

  const result = validateCategory(input, editorCategories, categoryEditor.used > 0);
  ui.showCategoryErrors(result.errors);
  if (!result.ok) return;

  try {
    await saveCategory(result.category);
    noteChange();
    await loadEditorCategories();
    await refreshAfterCategoryChange();
    closeCategoryEditor();
    ui.showToast('Сохранено');
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось сохранить. Подробности в консоли.');
  }
}

// Красная кнопка редактора: удалить (нет записей), скрыть (есть записи) или вернуть (скрытая)
async function handleCategoryAction() {
  const category = editorCategories.find((c) => c.id === categoryEditor?.id);
  if (!category) return;

  try {
    if (category.archived) {
      await saveCategory({ ...category, archived: false });
      ui.showToast('Категория возвращена в список');
    } else {
      if (editorCategories.filter((c) => !c.archived).length <= 1) {
        ui.showToast('Нужна хотя бы одна видимая категория');
        return;
      }
      if (categoryEditor.used > 0) {
        if (!ui.confirmAction(`Скрыть «${category.name}»? ${EDITOR_INFO[editorSection].noun} останутся в истории, но выбрать категорию в форме будет нельзя.`)) return;
        await saveCategory({ ...category, archived: true });
        ui.showToast('Категория скрыта');
      } else {
        if (!ui.confirmAction(`Удалить категорию «${category.name}»?`)) return;
        await deleteCategory(category.id);
        ui.showToast('Категория удалена');
      }
    }
    noteChange();
    await loadEditorCategories();
    await refreshAfterCategoryChange();
    closeCategoryEditor();
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось выполнить действие. Подробности в консоли.');
  }
}

// ---------- Данные: резервная копия, восстановление, CSV ----------

async function handleBackup() {
  // Данные берём из памяти, а не из базы: окно "Поделиться" на телефоне открывается только
  // сразу по касанию, а чтение базы занимает время.
  const backup = buildBackup(allCategories, allRecords, new Date(), { ...getTripsData(), ...getDailyData(), service: getServiceSettings() });
  try {
    const saved = await ui.saveBackupFile(`finance-backup-${today()}.json`, JSON.stringify(backup, null, 2));
    if (!saved) return; // окно "Поделиться" закрыли, ничего не выбрав
    markBackupDone(backup.exportedAt);
    ui.showToast('Резервная копия сохранена');
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось создать копию. Подробности в консоли.');
  }
}

// Копия сделана: сбрасываем счётчик изменений и напоминание
function markBackupDone(isoString) {
  setLastBackupAt(isoString);
  resetChanges();
  setSnoozeUntil(null);
  refreshReminder();
  refreshDataStatus();
}

function handleCsv() {
  try {
    // '\uFEFF' в начале подсказывает таблицам, что файл в UTF-8 (иначе русские буквы ломаются)
    ui.downloadFile(`finance-${today()}.csv`, '\uFEFF' + buildCsv(allRecords, allCategories, { ...getTripsData(), ...getDailyData() }), 'text/csv;charset=utf-8');
    ui.showToast('Файл CSV скачан');
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось выгрузить. Подробности в консоли.');
  }
}

async function handleRestore(file) {
  try {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      ui.alertMessage('Не удалось прочитать файл: это не JSON-копия приложения.');
      return;
    }

    const check = validateBackup(data, { requiredSection: SECTION });
    if (!check.ok) {
      ui.alertMessage('Этот файл не подходит:\n• ' + check.errors.join('\n• '));
      return;
    }

    const when = data.exportedAt ? ` от ${new Date(data.exportedAt).toLocaleDateString('ru-RU')}` : '';
    const trips = `Поездок — ${check.summary.trips}, расходов поездок — ${check.summary.tripExpenses}.\nЕжедневных расходов — ${check.summary.dailyExpenses}.`;
    const oldFormat = (data.trips === undefined ? '\nКопия сделана до появления поездок: текущие поездки будут удалены.' : '')
      + (data.dailyExpenses === undefined ? '\nКопия сделана до появления раздела «Расходы»: текущие ежедневные расходы будут удалены.' : '');
    const question = `Копия${when}: записей — ${check.summary.records}, категорий — ${check.summary.categories}.\n${trips}${oldFormat}\n\n`
      + 'Все текущие данные будут заменены. Продолжить?';
    if (!ui.confirmAction(question)) return;

    await saveSnapshot('Перед восстановлением из файла', 'safety');
    await replaceAllData({
      categories: data.categories, records: data.records, trips: data.trips ?? [], tripExpenses: data.tripExpenses ?? [],
      dailyExpenses: data.dailyExpenses ?? [],
    });
    const service = serviceFromBackup(data.service); // в старой копии их нет — текущие не трогаем
    if (service) {
      setServiceSettings(service);
      showServiceSettings();
    }
    resetChanges(); // данные теперь совпадают с файлом копии
    await refreshAfterReplace();
    ui.showToast('Данные восстановлены. Прежние сохранены в автокопиях.');
  } catch (err) {
    console.error(err);
    ui.alertMessage('Не удалось восстановить данные. Текущие данные не изменены. Подробности в консоли.');
  }
}

// ---------- Импорт из CSV и очистка ----------

function closeImport() {
  pendingImport = null;
  importResult = null;
  ui.closeImportPanel();
}

// Разобрать файл заново и обновить предпросмотр (вызывается при выборе файла и смене категории)
function refreshImportPreview() {
  const result = prepareImport(pendingImport.text, {
    section: SECTION,
    categories,
    defaultCategoryId: Number(ui.readImportCategory()),
    existingRecords: records,
  });
  if (!result.ok) {
    ui.alertMessage(result.error);
    closeImport();
    return;
  }
  importResult = result;
  ui.showImportPreview({
    fileName: pendingImport.fileName,
    total: result.total,
    ready: result.ready.length,
    duplicates: result.duplicates,
    errorsCount: result.errors.length,
    details: describeImport(result),
  });
}

async function handleImportFile(file) {
  try {
    const options = getVisibleCategories(categories).filter((c) => c.kind !== 'fuel');
    if (options.length === 0) {
      ui.alertMessage('Для импорта нужна хотя бы одна категория не по топливу. Добавьте её в настройках.');
      return;
    }
    pendingImport = { text: await file.text(), fileName: file.name };
    ui.fillImportCategories(options);
    refreshImportPreview();
  } catch (err) {
    console.error(err);
    ui.alertMessage('Не удалось прочитать файл. Подробности в консоли.');
  }
}

async function handleImportConfirm() {
  if (!importResult || importResult.ready.length === 0) return;
  const count = importResult.ready.length;
  try {
    await saveSnapshot('Перед импортом из CSV', 'safety');
    await addRecords(importResult.ready);
    noteChange(count);
    closeImport();
    await reload();
    ui.showToast(`Импортировано записей: ${count}`);
  } catch (err) {
    console.error(err);
    ui.alertMessage('Не удалось сохранить записи. Подробности в консоли.');
  }
}

async function handleClearRecords() {
  if (allRecords.length === 0) {
    ui.showToast('Записей нет');
    return;
  }
  const question = `Удалить ВСЕ записи автомобиля (${allRecords.length})? Категории и поездки останутся.\n\n`
    + 'Это действие нельзя отменить. Если данные нужны, сначала скачайте резервную копию.';
  if (!ui.confirmAction(question)) return;

  try {
    await saveSnapshot('Перед удалением всех записей', 'safety');
    await clearRecords();
    noteChange();
    exitEditMode();
    await reload();
    ui.showToast('Все записи удалены. Вернуть можно в «Автокопии в приложении».');
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось удалить. Подробности в консоли.');
  }
}

// ---------- Защита данных: автокопии, напоминания ----------

// Автокопия "начала дня": перед первым изменением данных за день запоминаем, как всё было.
async function ensureDailySnapshot() {
  try {
    if (allRecords.length === 0 && getTripExpenseCount() === 0 && getDailyExpenseCount() === 0) return; // защищать пока нечего
    if (getLastDailySnapshotDay() === today()) return;
    await saveSnapshot('Автокопия в начале дня', 'daily');
    setLastDailySnapshotDay(today());
  } catch (err) {
    console.error(err); // автокопия не должна мешать сохранению записи
  }
}

// Данные изменились: запоминаем это для напоминания о резервной копии
function noteChange(count = 1) {
  bumpChanges(count);
  refreshReminder();
  refreshDataStatus();
}

function refreshReminder() {
  const snoozeUntil = getSnoozeUntil();
  const snoozed = snoozeUntil !== null && new Date(snoozeUntil) > new Date();
  ui.showBackupReminder(
    snoozed
      ? null
      : getBackupReminder({
        recordCount: allRecords.length + getTripExpenseCount() + getDailyExpenseCount(),
        changes: getChangesSinceBackup(),
        lastBackupIso: getLastBackupAt(),
      }),
  );
}

// "Позже": не напоминаем 3 дня
function snoozeReminder() {
  setSnoozeUntil(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString());
  refreshReminder();
}

function refreshDataStatus() {
  ui.setDataStatus({ lastBackupIso: getLastBackupAt(), changes: getChangesSinceBackup(), persisted });
}

// После замены всех данных (восстановление из файла или из автокопии) обновляем экраны
async function refreshAfterReplace() {
  categories = await getCategories(SECTION);
  closeCategoryEditor();
  exitEditMode();
  await reload();
  await loadEditorCategories();
  if (snapshotsOpen) await showSnapshotsPanel();
}

async function showSnapshotsPanel() {
  try {
    snapshotsOpen = true;
    ui.showSnapshots(await getSnapshots(), { onSelect: handleSnapshotRestore });
  } catch (err) {
    console.error(err);
    ui.showToast('Не удалось открыть автокопии.');
  }
}

function closeSnapshotsPanel() {
  snapshotsOpen = false;
  ui.closeSnapshots();
}

async function handleSnapshotRestore(snapshot) {
  const question = `Вернуть данные к копии от ${ui.formatDateTime(snapshot.createdAt)}?\n\n`
    + `Записей в копии: ${snapshot.counts.records}${snapshot.counts.trips === undefined ? '. Копия сделана до появления поездок: текущие поездки будут удалены' : `, поездок: ${snapshot.counts.trips}`}.\n`
    + (snapshot.counts.dailyExpenses === undefined
      ? 'Копия сделана до появления раздела «Расходы»: текущие ежедневные расходы будут удалены.\n'
      : `Ежедневных расходов в копии: ${snapshot.counts.dailyExpenses}.\n`)
    + 'Текущие данные будут заменены, но перед этим приложение сохранит ещё одну автокопию.';
  if (!ui.confirmAction(question)) return;

  try {
    await saveSnapshot('Перед возвратом к автокопии', 'safety');
    await replaceAllData(snapshot.data);
    noteChange();
    await refreshAfterReplace();
    ui.showToast('Данные возвращены');
  } catch (err) {
    console.error(err);
    ui.alertMessage('Не удалось вернуть данные. Подробности в консоли.');
  }
}

// ---------- Статистика ----------

function renderService() {
  const info = nextService(getServiceSettings(), records, today());
  const km = (v) => `${v.toLocaleString('ru-RU')} км`;
  document.getElementById('service-info').textContent = !info
    ? 'Следующий сервис: укажите интервал и пробег последнего сервиса в настройках.'
    : info.left <= 0
      ? `Пора на сервис: пробег ${km(info.next)} пройден, перепробег ${km(-info.left)}.`
      : `Следующий сервис на ${km(info.next)}: осталось ${km(info.left)}${info.date ? `, примерно ${formatDate(info.date)}` : ''}.`;
}

// Сроки страховки и ТО на экране «Автомобиль»
function renderCarDates() {
  const box = document.getElementById('car-dates');
  if (!box) return;
  const items = deadlines(getServiceSettings(), today());
  box.hidden = items.length === 0;
  box.replaceChildren(...items.map((i) => {
    const line = document.createElement('span');
    line.className = i.expired ? 'date-expired' : i.soon ? 'date-soon' : 'date-ok';
    line.textContent = i.expired
      ? `${i.name}: срок истёк ${formatDate(i.date)}`
      : `${i.name} до ${formatDate(i.date)}${i.soon ? ` — осталось дней: ${i.days}` : ''}`;
    return line;
  }));
}

function initDateSettings() {
  document.getElementById('add-to-calendar')?.addEventListener('click', () => {
    const file = buildCalendar(getServiceSettings(), today());
    if (!file) return ui.showToast('Нет будущих сроков: укажите дату страховки или ТО');
    ui.downloadFile('car-dates.ics', file, 'text/calendar;charset=utf-8');
  });
  for (const [key, id] of [['insurance', 'insurance-until'], ['inspection', 'inspection-until']]) {
    document.getElementById(id)?.addEventListener('change', (event) => {
      setServiceSettings({ ...getServiceSettings(), [key]: event.target.value || null });
      noteChange();
      renderCarDates();
    });
  }
}

function showServiceSettings() {
  for (const [key, id] of [['insurance', 'insurance-until'], ['inspection', 'inspection-until']]) {
    const field = document.getElementById(id);
    if (field) field.value = getServiceSettings()[key] ?? '';
  }
  renderCarDates();
  const saved = getServiceSettings();
  for (const [key, id] of [['interval', 'service-interval'], ['last', 'service-last']]) {
    const field = document.getElementById(id);
    if (field) field.value = saved[key] ?? '';
  }
}

function initServiceSettings() {
  showServiceSettings();
  initDateSettings();
  for (const [key, id] of [['interval', 'service-interval'], ['last', 'service-last']]) {
    const field = document.getElementById(id);
    if (!field) continue;
    field.addEventListener('change', () => {
      const text = field.value.replace(/\s/g, '');
      const value = text === '' ? null : Number(text);
      if (value !== null && !(Number.isInteger(value) && value > 0)) return ui.showToast('Введите целое число километров');
      setServiceSettings({ ...getServiceSettings(), [key]: value });
      noteChange(); // настройки тоже входят в копию
      refreshStats();
    });
  }
}

function refreshStats() {
  renderService();
  showStatsScope(statsScope);
  if (statsScope !== 'car') {
    // Все расходы вместе или один раздел (поездки / расходы): автомобиль + ежедневные + поездки. Данные двух последних лежат в памяти их модулей
    const items = buildGeneralItems({
      carRecords: records, carCategories: categories,
      dailyExpenses: getDailyData().dailyExpenses, dailyCategories: getDailyCategories(),
      tripExpenses: getTripsData().tripExpenses, tripCategories: getTripCategories(), trips: getTripsData().trips,
    });
    statsItems = items;
    statsModel = buildGeneralModel({ kind: readStatsPeriod(), month: statsMonth, items, today: today(), only: statsScope === 'all' ? null : statsScope });
    renderGeneralView(statsModel, { onSelectCategory: openCategoryDetail });
    return;
  }
  statsModel = buildStatsModel({ kind: readStatsPeriod(), month: statsMonth, records, categories, today: today() });
  renderStatsView(statsModel, { costMode, onCostModeChange: handleCostModeChange, onSelectCategory: openCategoryDetail });
}

// Нажали на категорию в аналитике: показываем её расходы за выбранный период отдельным экраном
function openCategoryDetail(c) {
  categoryScrollY = window.scrollY;
  showCategoryDetail(c);
}

// Собрать и показать расходы категории по свежим данным (сама категория запоминается: к ней возвращаемся после правки расхода)
function showCategoryDetail(c) {
  openedCategory = c;
  const car = statsScope === 'car';
  // В режиме «Авто» категории считаются по записям автомобиля, в остальных — по общему списку расходов
  const items = car ? buildGeneralItems({ carRecords: records, carCategories: categories }) : statsItems;
  const key = car ? `car:${c.id}` : c.key;
  const entries = car
    ? categoryRecords(records, c.id, statsModel.range)
    : categoryEntries(statsItems, c.key, statsModel.range);
  const compare = statsModel.compareRange;
  const previous = !compare ? null : (car ? categoryRecords(records, c.id, compare) : categoryEntries(statsItems, c.key, compare))
    .reduce((sum, e) => sum + e.amount, 0);
  renderCategoryDetail({
    previous,
    compareTitle: statsModel.compareTitle,
    title: c.name,
    source: !car && !statsModel.only ? c.sourceLabel : '', // в режиме «Все» подписываем раздел
    rangeText: categoryRangeText(entries),
    entries,
    chart: buildCategoryChart(items, key, statsModel), // как менялись траты по этой категории за период
    section: key.split(':')[0],
    onSelectEntry: editFromCategory,
  });
  ui.showScreen('category');
}

// В тексте периода средний расход общий по всем тратам — на экране категории считаем его по ней
function categoryRangeText(entries) {
  const { rangeText, range } = statsModel;
  const total = entries.reduce((sum, e) => sum + e.amount, 0);
  const days = (Date.parse(range.to) - Date.parse(range.from)) / 86400000 + 1;
  return rangeText.replace(/в среднем \d+ zł/, `в среднем ${Math.round(total / (days / 30.44))} zł`);
}

// Нажали на расход в списке категории: открываем его на изменение в своём разделе.
// После сохранения, удаления или отмены возвращаемся в этот же список (уже с новыми данными).
function editFromCategory(entry) {
  ui.showScreen('main');
  const fuelId = String(entry.id).startsWith('car-') ? Number(String(entry.id).slice(4)) : null; // заправка из поездки
  if (entry.source === 'car' || fuelId !== null) {
    const record = records.find((r) => r.id === (fuelId ?? entry.id));
    if (!record) { reopenCategoryDetail(); return; }
    cancelRecognition();
    editReturnTab = 'category';
    ui.showTab('entry');
    handleSelect(record);
  } else if (entry.source === 'daily') {
    ui.showTab('daily');
    if (!editDailyExpense(entry.id, reopenCategoryDetail)) reopenCategoryDetail();
  } else {
    ui.showTab('trips');
    if (!editTripExpense(entry.id, reopenCategoryDetail)) reopenCategoryDetail();
  }
}

// Вернуться в список категории после правки: аналитику и список пересобираем по новым данным
function reopenCategoryDetail() {
  if (!openedCategory) return;
  ui.showTab('stats');
  refreshStats();
  showCategoryDetail(openedCategory);
}

// Назад из списка: возвращаемся к тому же месту аналитики
function closeCategoryDetail() {
  openedCategory = null;
  ui.showScreen('main');
  window.scrollTo(0, categoryScrollY);
}

// Переключатель «Все / Авто / Поездки / Расходы»: запоминаем выбор и возвращаемся к текущему месяцу
function handleStatsScopeChange(scope) {
  if (scope === statsScope) return;
  statsScope = scope;
  setStatsScope(scope);
  statsMonth = null;
  refreshStats();
}

// Переключатель "100 км / 1000 км" в плитке стоимости
function handleCostModeChange(mode) {
  costMode = mode;
  setCostMode(mode);
  refreshStats();
}

// Сменили период: возвращаемся к текущему месяцу
function handleStatsPeriodChange() {
  statsMonth = null;
  refreshStats();
}

// Стрелки: -1 — предыдущий месяц, +1 — следующий
function handleMonthNav(direction) {
  const nav = statsModel?.monthNav;
  const target = direction < 0 ? nav?.prevMonth : nav?.nextMonth;
  const allowed = direction < 0 ? nav?.canPrev : nav?.canNext;
  if (!target || !allowed) return;
  statsMonth = target;
  refreshStats();
}

// ---------- Журнал ----------

// Журнал: всё, что внесено в категории, кроме топлива, от старых записей к новым
function refreshHistory({ rebuildOptions = true } = {}) {
  let selection = readHistorySelection() || 'all';
  if (rebuildOptions) {
    const options = getHistoryOptions(categories, records);
    if (!options.some((o) => o.value === selection)) selection = 'all';
    fillHistoryOptions(options, selection);
  }
  renderHistory(buildHistory({ records, categories, selection }), { onSelect: handleHistoryEdit });
}

// Нажали на запись в Журнале: открываем её на изменение во вкладке "Ввод"; после изменения вернёмся в Журнал
function handleHistoryEdit(record) {
  editReturnTab = 'history';
  ui.showTab('entry');
  handleSelect(record);
}

// ---------- Заполнение формы по фото чека ----------

// Фото -> текст (на устройстве) -> сумма, литры, дата -> форма. Дальше пользователь правит поля и вводит пробег.
async function handleReceiptPhoto(file) {
  if (ocrBusy) return;
  if (editingId !== null) {
    ui.showToast('Сначала завершите изменение записи');
    return;
  }
  ocrBusy = true;
  setReceiptBusy(true);
  ui.showScreen('main'); // фото могли выбрать из галереи в настройках
  ui.showTab('entry');
  showReceiptStatus('Готовлю фото…');
  try {
    const text = await recognizeReceipt(file, (message) => showReceiptStatus(message));
    lastReceiptText = text;
    if (text.trim() === '') {
      showReceiptStatus('Текст не найден. Снимите чек ближе, при хорошем свете и без бликов.', 'warn');
      return;
    }
    applyReceipt(parseReceipt(text, { today: today(), categories: getVisibleCategories(categories) }));
  } catch (err) {
    const message = describeOcrError(err);
    if (message === null) return; // отмена: пользователь начал править запись
    console.error(err);
    showReceiptStatus(message, 'warn');
  } finally {
    ocrBusy = false;
    setReceiptBusy(false);
  }
}

// Красный кружок: отменить всё введённое, в том числе распознанное с чека
function handleDiscard() {
  cancelRecognition();   // если фото ещё читается
  showReceiptStatus(''); // убрать заметку о чеке
  ui.resetAfterSave();   // очистить пробег, сумму, литры и комментарий
  ui.setDate(today());   // дату с чека тоже сбрасываем
  refreshForm();
  ui.showToast('Ввод отменён');
}

// Подставить найденное в форму; пробег на чеке нет, поэтому курсор встаёт на него
function applyReceipt(parsed) {
  ui.applyReceiptToForm({
    date: parsed.date,
    amount: parsed.amount,
    liters: parsed.isFuel ? parsed.liters : null,
    categoryId: parsed.categoryId,
    comment: parsed.isFuel ? null : parsed.merchant, // у топлива вместо комментария литры
  });
  refreshForm(); // обновить поля под выбранную категорию
  ui.focusMileage();

  const notes = [...parsed.warnings];
  if (!parsed.isFuel && parsed.categoryId == null) notes.push('Категорию выберите сами.');
  showReceiptStatus(notes.join('\n'), 'warn');
  ui.showToast('Проверьте данные и введите пробег');
}

// ---------- Работа без интернета ----------

// Service worker хранит копию приложения на устройстве. Работает только по https или на localhost.
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./service-worker.js').catch((err) => {
    console.error('Не удалось подключить работу без интернета:', err);
  });
}

// ---------- Запуск ----------

(async function start() {
  try {
    ui.initTabs();
    ui.initTabBarKeyboardHiding();
    ui.initTabSwipe();
    ui.initErrorClearing();
    ui.initTheme();
    await seedCategoriesIfEmpty(DEFAULT_CATEGORIES);
    categories = await getCategories(SECTION);

    ui.fillCategories(getVisibleCategories(categories));
    ui.fillCurrencies();
    ui.setCurrencyEnabled(MULTI_CURRENCY);
    ui.setDate(today());

    ui.initNumberFormatting(); // деление на разряды при вводе

    // Главный экран
    ui.onFormChange(refreshForm);
    ui.onCurrencyChange(handleCurrencyChange);
    ui.onSubmit(handleSave);
    ui.onCancelEdit(() => { if (exitEditMode({ goBack: true })) reopenCategoryDetail(); });
    ui.onDelete(handleDelete);

    // Настройки
    ui.onOpenSettings(openSettings);
    ui.onCloseSettings(closeSettings);
    onCategoryBack(closeCategoryDetail);
    ui.onAddCategory(handleAddCategory);
    ui.onCategorySectionChange(handleCategorySectionChange);
    ui.onCategorySubmit(handleCategorySave);
    ui.onCategoryCancel(closeCategoryEditor);
    ui.onCategoryAction(handleCategoryAction);
    renderCategorySettings();

    // Данные
    ui.onExportBackup(handleBackup);
    ui.onExportCsv(handleCsv);
    ui.onRestoreFile(handleRestore);
    ui.onOpenSnapshots(showSnapshotsPanel);
    ui.onCloseSnapshots(closeSnapshotsPanel);
    ui.onImportFile(handleImportFile);
    ui.onImportCategoryChange(refreshImportPreview);
    ui.onImportConfirm(handleImportConfirm);
    ui.onImportCancel(closeImport);
    ui.onClearRecords(handleClearRecords);

    onStatsPeriodChange(handleStatsPeriodChange); // вкладка "Статистика"
    onMonthNav(handleMonthNav);
    onStatsScopeChange(handleStatsScopeChange);
    // Ежедневные расходы и поездки меняются на своих вкладках, поэтому статистику обновляем при переходе на неё
    ui.onTabChange((name) => { if (name === 'stats') refreshStats(); });
    onHistoryChange(() => refreshHistory({ rebuildOptions: false }));
    onReceiptPhoto(handleReceiptPhoto);
    ui.onDiscard(handleDiscard);
    onReceiptShowText(() => toggleReceiptDebug(lastReceiptText));

    // Поездки: данные для копии берутся из trips-app.js, изменения попадают в напоминание о копии
    document.getElementById('trip-cancel').addEventListener('click', () => { setFormTrip(null); refreshForm(); });
    initServiceSettings();
    await initTrips({
      beforeChange: ensureDailySnapshot,
      afterChange: noteChange,
      getFuel: () => tripFuelExpenses(allRecords),
      saveFuel: saveTripFuel,
      lastMileage: () => getLastMileage(records),
      editFuel: (id) => {
        const record = records.find((r) => r.id === id);
        if (!record) return;
        if (editingId === null && !ui.isFormUntouched()) return ui.showToast('Сначала закончите ввод в разделе «Автомобиль»');
        ui.showScreen('main');
        handleHistoryEdit(record);
        editReturnTab = 'entry';
      },
      unlinkFuel: unlinkTripFuel,
    });
    await initDaily({ beforeChange: ensureDailySnapshot, afterChange: noteChange }); // то же для раздела «Расходы»

    // Напоминание о копии
    ui.onReminderSave(handleBackup);
    ui.onReminderLater(snoozeReminder);

    persisted = await requestPersistentStorage(); // просим браузер не очищать данные
    await reload();
    registerServiceWorker();
  } catch (err) {
    console.error(err);
    ui.showFatalError('Не удалось запустить хранилище: ' + err.message);
  }
})();
