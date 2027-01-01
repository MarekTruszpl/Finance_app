import { trendPeriod } from './stats.js';
import { serviceFromBackup, deadlines, buildCalendar } from './service.js';
// tests.js — проверки для logic.js.
// Запуск: откройте tests.html через Live Server (результат на странице и в консоли).
import {
  parseNumber, validateRecord, getTotalMileage, getLastMileage, getFuelMileageInfo,
  getLastRate, convertToBase, daysSince, validateCategory, describeMissingFields, getVisibleCategories, formatNumberInput,
  getLastMileageForGroup, buildBackup, validateBackup, buildCsv, getBackupReminder, localDateOf,
  TILE_NAME_MAX, TILE_WORD_MAX, longestWord,
} from './logic.js';
import { DEFAULT_DAILY_CATEGORIES } from './defaults.js';
import { iconKeyFor } from './category-icons.js';
import { parseCsv, normalizeNumberText, parseDateText, prepareImport, describeImport } from './importer.js';
import {
  niceScale, percentChange, getPeriod, groupRanges, getMileageDriven, summarize,
  cumulativeByDay, byCategory, buildStatsModel, shiftMonth, getHistoryOptions, buildHistory, categoryRecords,
} from './stats.js';
import { lockAxis, swipeDirection, neighborTab } from './swipe.js';
import { carMoneyRecords, tripFuelExpenses, unlinkTrip } from './trip-fuel.js';
import { parseReceipt } from './receipt.js';
import {
  validateTrip, validateTripExpense, defaultRateFor, defaultExpenseDate, tripDays, summarizeTrip,
  buildTripList, sortExpenses, formatTripDates, previewBase,
} from './trips.js';
import {
  buildGeneralItems, summarizeGeneral, byGeneralCategory, bySource, buildGeneralModel, categoryEntries, buildCategoryChart,
} from './stats-general.js';
import {
  validateDailyExpense, monthOf, shiftMonth as dailyShiftMonth, formatMonthTitle, getMonthNav, sortDaily,
  expensesOfMonth, summarizeMonth, orderCategories,
} from './daily.js';
import { fitSize, enhanceGray, describeOcrStatus, describeOcrError, OcrError } from './ocr.js';

const results = [];
const check = (name, condition) => results.push({ name, ok: Boolean(condition) });

// Тестовые данные
const fuel = { id: 1, kind: 'fuel' };
const repair = { id: 2, kind: 'regular' };
const saved = [
  { id: 1, date: '2026-01-10', mileage: 100000 },
  { id: 2, date: '2026-02-10', mileage: 100500 },
];
const base = { section: 'car', date: '2026-03-01', mileage: '101000', amount: '3200', liters: '50', comment: '' };

// parseNumber
check('parseNumber: запятая "45,5" -> 45.5', parseNumber('45,5') === 45.5);
check('parseNumber: буквы -> NaN', Number.isNaN(parseNumber('abc')));
check('parseNumber: минус -> NaN', Number.isNaN(parseNumber('-5')));
check('parseNumber: пустая строка -> NaN', Number.isNaN(parseNumber('')));

// Топливо
const okFuel = validateRecord(base, fuel, saved);
check('топливо: корректная запись проходит', okFuel.ok);
check('топливо: числа сохраняются числами', okFuel.record.mileage === 101000 && okFuel.record.liters === 50);
check('топливо: без литров -> ошибка', validateRecord({ ...base, liters: '' }, fuel, saved).errors.liters);
check('топливо: литры 0 -> ошибка', validateRecord({ ...base, liters: '0' }, fuel, saved).errors.liters);

// Не топливо
const okRepair = validateRecord({ ...base, liters: '', comment: ' Замена колодок ' }, repair, saved);
check('ремонт: литры не нужны', okRepair.ok && okRepair.record.liters === null);
check('ремонт: комментарий обрезает пробелы', okRepair.record.comment === 'Замена колодок');
check('ремонт: длинный комментарий -> ошибка', validateRecord({ ...base, comment: 'я'.repeat(201) }, repair, saved).errors.comment);

// Сумма, дата, категория
check('сумма 0 -> ошибка', validateRecord({ ...base, amount: '0' }, fuel, saved).errors.amount);
check('сумма текстом -> ошибка', validateRecord({ ...base, amount: 'много' }, fuel, saved).errors.amount);
check('дата в будущем -> ошибка', validateRecord({ ...base, date: '2999-01-01' }, fuel, saved).errors.date);
check('несуществующая дата -> ошибка', validateRecord({ ...base, date: '2026-02-30' }, fuel, saved).errors.date);
check('категория не выбрана -> ошибка', validateRecord(base, null, saved).errors.category);

// Пробег
check('пробег меньше предыдущего -> ошибка', validateRecord({ ...base, mileage: '100400' }, fuel, saved).errors.mileage);
check('пробег дробный -> ошибка', validateRecord({ ...base, mileage: '101000.5' }, fuel, saved).errors.mileage);
check('запись "задним числом" между соседями проходит', validateRecord({ ...base, date: '2026-01-20', mileage: '100200' }, fuel, saved).ok);
check('задним числом, но больше следующей записи -> ошибка', validateRecord({ ...base, date: '2026-01-20', mileage: '100900' }, fuel, saved).errors.mileage);
check('редактирование: запись не конфликтует сама с собой', validateRecord({ ...base, id: 2, date: '2026-02-10', mileage: '100500' }, fuel, saved).ok);

// Подсчёт пробега
check('общий пробег: нет записей -> 0', getTotalMileage([]) === 0);
check('общий пробег: одна запись -> 0', getTotalMileage([{ mileage: 100000 }]) === 0);
check('общий пробег: max - min', getTotalMileage(saved) === 500);
check('последний пробег', getLastMileage(saved) === 100500 && getLastMileage([]) === null);


// Валюта
check('валюта по умолчанию: PLN', okFuel.record.currency === 'PLN');
check('валюта передаётся из формы', validateRecord({ ...base, currency: 'EUR', rate: '4,3' }, fuel, saved).record.currency === 'EUR');

// Подсказка "+N км" для топлива
const mixed = [
  { id: 1, date: '2026-01-10', category_id: 1, mileage: 100000 }, // заправка
  { id: 2, date: '2026-01-15', category_id: 2, mileage: 100300 }, // ремонт
  { id: 3, date: '2026-02-10', category_id: 1, mileage: 100500 }, // заправка
];
const info = getFuelMileageInfo({ date: '2026-03-01', mileage: '101000' }, fuel, mixed);
check('подсказка: +500 от прошлой заправки', info && info.previous === 100500 && info.delta === 500);
check('подсказка: ремонт не считается заправкой', getFuelMileageInfo({ date: '2026-01-20', mileage: '100400' }, fuel, mixed).previous === 100000);
check('подсказка: не топливо -> null', getFuelMileageInfo({ date: '2026-03-01', mileage: '101000' }, repair, mixed) === null);
check('подсказка: заправок нет -> null', getFuelMileageInfo({ date: '2026-03-01', mileage: '101000' }, fuel, []) === null);
check('подсказка: пробег не введён -> delta null', getFuelMileageInfo({ date: '2026-03-01', mileage: '' }, fuel, mixed).delta === null);

// Курс и валюта
check('PLN: курс 1, сумма в базовой = сумма', okFuel.record.rate === 1 && okFuel.record.amount_base === 3200);
const usd = validateRecord({ ...base, currency: 'USD', amount: '100', rate: '3,9' }, fuel, saved);
check('USD: сохраняется в долларах', usd.ok && usd.record.currency === 'USD' && usd.record.amount === 100);
check('USD: курс 3,9 и пересчёт в злоты 390', usd.record.rate === 3.9 && usd.record.amount_base === 390);
check('USD без курса -> ошибка', validateRecord({ ...base, currency: 'USD', rate: '' }, fuel, saved).errors.rate);
check('USD курс 0 -> ошибка', validateRecord({ ...base, currency: 'USD', rate: '0' }, fuel, saved).errors.rate);
check('USD курс текстом -> ошибка', validateRecord({ ...base, currency: 'USD', rate: 'abc' }, fuel, saved).errors.rate);
check('PLN: введённый курс игнорируется', validateRecord({ ...base, currency: 'PLN', rate: 'abc' }, fuel, saved).record.rate === 1);
check('convertToBase округляет до копеек', convertToBase(33.33, 3.9) === 129.99);

const rated = [
  { id: 1, date: '2026-03-05', currency: 'USD', rate: 3.9 },
  { id: 2, date: '2026-03-07', currency: 'USD', rate: 4 },
  { id: 3, date: '2026-03-06', currency: 'EUR', rate: 4.3 },
  { id: 4, date: '2026-03-07', currency: 'USD', rate: 4.1 },
  { id: 5, date: '2026-03-01', currency: 'PLN' },
];
check('последний курс: берём самую позднюю дату', getLastRate('EUR', rated).rate === 4.3);
check('последний курс: при равной дате — более новая запись', getLastRate('USD', rated).rate === 4.1);
check('последний курс: дата возвращается', getLastRate('USD', rated).date === '2026-03-07');
check('последний курс: валюты ещё не было -> null', getLastRate('GBP', rated) === null);
check('daysSince: 30 дней', daysSince('2026-01-01', new Date(2026, 0, 31)) === 30);

// Редактирование
check('редактирование: id сохраняется в записи', validateRecord({ ...base, id: 2, date: '2026-02-10', mileage: '100500' }, fuel, saved).record.id === 2);
check('редактирование: нельзя превысить пробег следующей записи', validateRecord({ ...base, id: 1, date: '2026-01-10', mileage: '100600' }, fuel, saved).errors.mileage);
const editInfo = getFuelMileageInfo({ id: 3, date: '2026-02-10', mileage: '100600' }, fuel, mixed);
check('редактирование: заправка не сравнивается сама с собой', editInfo.previous === 100000 && editInfo.delta === 600);

// Категории
const cats = [
  { id: 1, section: 'car', name: 'Топливо', kind: 'fuel' },
  { id: 2, section: 'car', name: 'Ремонт', kind: 'regular', archived: true },
];
const newCat = validateCategory({ section: 'car', name: '  Мойка   авто ', kind: 'regular' }, cats);
check('категория: новая проходит, пробелы убираются', newCat.ok && newCat.category.name === 'Мойка авто' && newCat.category.archived === false);
check('категория: пустое название -> ошибка', validateCategory({ section: 'car', name: '  ', kind: 'regular' }, cats).errors.name);
check('категория: название длиннее 40 -> ошибка', validateCategory({ section: 'car', name: 'я'.repeat(41), kind: 'regular' }, cats).errors.name);
check('категория: повтор названия без учёта регистра -> ошибка', validateCategory({ section: 'car', name: 'ТОПЛИВО', kind: 'regular' }, cats).errors.name);
check('категория: своё же название при редактировании ок', validateCategory({ id: 1, section: 'car', name: 'Топливо', kind: 'fuel' }, cats, true).ok);
check('категория: неизвестный тип -> ошибка', validateCategory({ section: 'car', name: 'Х', kind: 'other' }, cats).errors.kind);
check('категория: тип с записями менять нельзя', validateCategory({ id: 1, section: 'car', name: 'Топливо', kind: 'regular' }, cats, true).errors.kind);
check('категория: тип без записей менять можно', validateCategory({ id: 1, section: 'car', name: 'Топливо', kind: 'regular' }, cats, false).ok);
check('категория: признак "скрыта" сохраняется', validateCategory({ id: 2, section: 'car', name: 'Ремонт 2', kind: 'regular' }, cats).category.archived === true);
check('видимые категории: скрытые не показываются', getVisibleCategories(cats).length === 1);
check('видимые категории: нужная скрытая остаётся', getVisibleCategories(cats, 2).length === 2);

// Деление на разряды при вводе
const NB = '\u00A0';
check('разряды: 100500 -> "100 500"', formatNumberInput('100500') === `100${NB}500`);
check('разряды: 1234567 -> "1 234 567"', formatNumberInput('1234567') === `1${NB}234${NB}567`);
check('разряды: короткое число без изменений', formatNumberInput('999') === '999');
check('разряды: буквы убираются', formatNumberInput('12ab3') === '123');
check('разряды: целое поле убирает запятую', formatNumberInput('12,5') === '125');
check('разряды: дробная часть "1234,5"', formatNumberInput('1234,5', { decimals: 2 }) === `1${NB}234,5`);
check('разряды: точка превращается в запятую', formatNumberInput('1234.5', { decimals: 2 }) === `1${NB}234,5`);
check('разряды: не больше 2 знаков после запятой', formatNumberInput('1,2345', { decimals: 2 }) === '1,23');
check('разряды: ",5" -> "0,5"', formatNumberInput(',5', { decimals: 2 }) === '0,5');
check('разряды: запятая в конце сохраняется', formatNumberInput('5,', { decimals: 2 }) === '5,');
check('разряды: ведущие нули убираются', formatNumberInput('007') === '7');
check('разряды: пустая строка', formatNumberInput('') === '');
check('parseNumber: понимает пробел-разряд', parseNumber(`100${NB}500`) === 100500 && parseNumber('1 234,5') === 1234.5);
check('parseNumber: узкий неразрывный пробел', parseNumber('1\u202F234') === 1234);
check('валидация принимает отформатированный пробег', validateRecord({ ...base, mileage: `101${NB}000`, amount: `3${NB}200` }, fuel, saved).ok);

// Последний пробег по группам (топливо / остальные)
const groupCats = [{ id: 1, kind: 'fuel' }, { id: 2, kind: 'regular' }];
const groupRecs = [
  { id: 1, category_id: 1, mileage: 102800 },
  { id: 2, category_id: 2, mileage: 98000 },
  { id: 3, category_id: 2, mileage: 99000 },
];
check('группа топливо: 102800', getLastMileageForGroup(groupRecs, groupCats, { fuel: true }) === 102800);
check('группа не топливо: 99000', getLastMileageForGroup(groupRecs, groupCats, { fuel: false }) === 99000);
check('группа без записей -> null', getLastMileageForGroup([groupRecs[0]], groupCats, { fuel: false }) === null);

// Резервная копия
const bCats = [{ id: 1, section: 'car', name: 'Топливо', kind: 'fuel' }, { id: 2, section: 'car', name: 'Ремонт', kind: 'regular' }];
const bRecs = [
  { id: 1, section: 'car', date: '2026-03-01', category_id: 1, mileage: 100000, amount: 3200.5, liters: 50, comment: '', currency: 'PLN', rate: 1, amount_base: 3200.5 },
  { id: 2, section: 'car', date: '2026-02-10', category_id: 2, mileage: 99000, amount: 150, liters: null, comment: 'Масло; фильтр "Mann"' },
  { id: 3, section: 'car', date: '2026-02-11', category_id: 2, mileage: 99100, amount: 20, liters: null, comment: '=1+1' },
];
const backup = buildBackup(bCats, bRecs, new Date('2026-10-31T10:00:00Z'));
check('копия: служебные поля', backup.app === 'finance-app' && backup.schemaVersion === 3 && backup.exportedAt === '2026-10-31T10:00:00.000Z');
check('копия: после JSON проходит проверку', validateBackup(JSON.parse(JSON.stringify(backup)), { requiredSection: 'car' }).ok);
check('копия: сводка', validateBackup(backup).summary.records === 3);
check('копия: чужой файл -> ошибка', !validateBackup({ hello: 1 }).ok);
check('копия: более новая версия -> ошибка', !validateBackup({ ...backup, schemaVersion: 99 }).ok);
check('копия: запись с неизвестной категорией -> ошибка', !validateBackup({ ...backup, records: [{ ...bRecs[0], category_id: 77 }] }).ok);
check('копия: плохая дата -> ошибка', !validateBackup({ ...backup, records: [{ ...bRecs[0], date: '2026-02-30' }] }).ok);
check('копия: повтор id -> ошибка', !validateBackup({ ...backup, records: [bRecs[0], bRecs[0]] }).ok);
check('копия: нет категорий нужного раздела -> ошибка', !validateBackup(backup, { requiredSection: 'travel' }).ok);
check('копия: пустые категории -> ошибка', !validateBackup({ ...backup, categories: [], records: [] }).ok);

// CSV
const csv = buildCsv(bRecs, bCats).split('\r\n');
check('csv: заголовок', csv[0] === 'Раздел;Дата;Категория;Пробег;Сумма;Валюта;Курс;Сумма в zł;Литры;Поездка;Комментарий');
check('csv: сортировка по дате', csv[1].includes('2026-02-10') && csv[3].includes('2026-03-01'));
check('csv: запятая вместо точки, пустой комментарий', csv[3] === 'Автомобиль;2026-03-01;Топливо;100000;3200,5;PLN;1;3200,5;50;;');
check('csv: ; и кавычки в комментарии экранируются', csv[1].endsWith('"Масло; фильтр ""Mann"""'));
check('csv: формула в комментарии обезврежена', csv[2].endsWith("'=1+1"));

const fullCsv = buildCsv(bRecs, bCats, {
  trips: [{ id: 1, name: 'Рим' }],
  tripExpenses: [{ id: 1, trip_id: 1, date: '2026-04-01', category_id: 99, amount: 10, currency: 'EUR', rate: 4.3, amount_base: 43, comment: 'кофе' }],
  dailyExpenses: [{ id: 1, date: '2026-04-02', category_id: 98, amount: 5.5, comment: 'хлеб' }],
});
check('csv: поездки и расходы тоже выгружаются', fullCsv.includes('Путешествия;2026-04-01;Без категории;;10;EUR;4,3;43;;Рим;кофе') && fullCsv.includes('Расходы;2026-04-02;Без категории;;5,5;PLN;1;5,5;;;хлеб'));
const reimport = prepareImport(fullCsv, { section: 'car', categories: [{ id: 2, section: 'car', name: 'Ремонт', kind: 'regular' }], defaultCategoryId: 2 });
check('csv: повторный импорт берёт только автомобиль', reimport.total === bRecs.length);

// Топливо в поездках
const fuelRecs = [
  { id: 1, date: '2026-05-01', mileage: 1000, amount: 200 },
  { id: 2, date: '2026-05-02', mileage: 1500, amount: 50, currency: 'EUR', rate: 4.3, amount_base: 215, trip_id: 7 },
];
check('топливо поездки: не входит в деньги машины', carMoneyRecords(fuelRecs).length === 1);
check('топливо поездки: входит в расходы поездки в zł', tripFuelExpenses(fuelRecs, 7)[0].amount_base === 215 && tripFuelExpenses(fuelRecs, 8).length === 0);
check('топливо поездки: после удаления поездки пробег остаётся', unlinkTrip(fuelRecs, 7)[1].mileage === 1500 && carMoneyRecords(unlinkTrip(fuelRecs, 7)).length === 2);

const fuelCats = [{ id: 1, section: 'car', name: 'Топливо', kind: 'fuel' }];
const fuelStatRecs = fuelRecs.map((r) => ({ ...r, category_id: 1, liters: 40 }));
const fuelCarModel = buildStatsModel({ kind: 'month', records: fuelStatRecs, categories: fuelCats, today: '2026-05-10' });
check('аналитика авто: топливо поездки не в деньгах, пробег учтён', fuelCarModel.current.total === 200 && fuelCarModel.current.mileage === 500);
const fuelItems = buildGeneralItems({ carRecords: fuelStatRecs, carCategories: fuelCats });
check('общая аналитика: топливо поездки в «Поездках» и один раз', fuelItems.length === 2 && fuelItems.find((i) => i.source === 'trips').amount === 215 && fuelItems.reduce((a, i) => a + i.amount, 0) === 415);

// Пробег на стыке месяцев делится по дням
const splitRecs = [{ date: '2026-11-19', mileage: 268030 }, { date: '2026-12-02', mileage: 268456 }];
check('пробег: декабрю достаются 2 дня из 13', getMileageDriven(splitRecs, '2026-12-01', '2026-12-31') === 66);
check('пробег: ноябрю достаётся остальное, ничего не теряется', getMileageDriven(splitRecs, '2026-11-01', '2026-11-30') === 360);

check('копия: настройки сервиса сохраняются и читаются обратно',
  serviceFromBackup(JSON.parse(JSON.stringify(buildBackup([], [], new Date(), { service: { interval: 10000, last: 95000 } }))).service).last === 95000);
check('копия: старая копия без настроек сервиса их не стирает', serviceFromBackup(undefined) === null);

check('стоимость 1000 км со всеми расходами: включает топливо поездки', fuelCarModel.current.costAllPer1000 === ((200 + 215) / 500) * 1000);

check('плитка топлива: сумма из поездки считается отдельно', fuelCarModel.current.tripFuel === 215 && fuelCarModel.current.total === 200);

const due = deadlines({ insurance: '2026-05-31', inspection: '2026-04-30' }, '2026-05-01');
check('сроки: предупреждение за 30 дней и истёкший срок', due[0].soon && due[0].days === 30 && due[1].expired);
check('сроки: сохраняются в копии', serviceFromBackup({ insurance: '2027-01-15' }).insurance === '2027-01-15');

const ics = buildCalendar({ insurance: '2027-01-10' }, '2026-12-01');
check('календарь: отдельные события за 30 дней, за 7 и в сам срок', ['20261211', '20270103', '20270110'].every((d) => ics.includes(`DTSTART;VALUE=DATE:${d}`)));
check('календарь: прошедшие напоминания пропускаются', buildCalendar({ insurance: '2027-01-10' }, '2027-01-05').split('BEGIN:VEVENT').length === 2);
check('календарь: без дат файл не создаётся', buildCalendar({}, '2026-12-27') === null);

const m3 = getPeriod('m3', '2026-12-27');
check('3 месяца: равные отрезки до сегодняшнего дня', m3.from === '2026-10-01' && m3.compare.from === '2026-07-01' && m3.compare.to === '2026-09-27');
const m6 = getPeriod('m6', '2026-02-15');
check('6 месяцев: переход через год', m6.from === '2025-09-01' && m6.compare.from === '2025-03-01' && m6.compare.to === '2025-08-15');
check('3 месяца: без полной истории сравнения нет', trendPeriod(m3, '2026-09-10', () => 0).period.compare === null);

// Импорт из CSV (формат вашей таблицы: пустой столбец A, заголовки Data / Koszt / Przebieg)
check('csv-разбор: кавычки и перенос строки в ячейке', JSON.stringify(parseCsv('a,"b\nc",d')) === JSON.stringify([['a', 'b\nc', 'd']]));
check('csv-разбор: "" внутри кавычек', parseCsv('"он сказал ""да""",x')[0][0] === 'он сказал "да"');
check('csv-разбор: BOM убирается', parseCsv('\uFEFFa,b')[0][0] === 'a');
check('число из таблицы: "200 zł"', normalizeNumberText('200 zł') === '200');
check('число из таблицы: "1 200,50 zł"', normalizeNumberText('1 200,50 zł') === '1200.50');
check('число из таблицы: "123.000" (разряды)', normalizeNumberText('123.000') === '123000');
check('число из таблицы: "1.234,56"', normalizeNumberText('1.234,56') === '1234.56');
check('число из таблицы: "1,234.56"', normalizeNumberText('1,234.56') === '1234.56');
check('число из таблицы: "0,500" — дробь', normalizeNumberText('0,500') === '0.500');
check('число из таблицы: без цифр -> пусто', normalizeNumberText('abc') === '');
check('число из таблицы: минус сохраняется', normalizeNumberText('-50 zł') === '-50');
check('дата: 14.03.2025', parseDateText('14.03.2025') === '2025-03-14');
check('дата: 5.6.25', parseDateText('5.6.25') === '2025-06-05');
check('дата: ГГГГ-ММ-ДД', parseDateText('2025-03-14') === '2025-03-14');
check('дата: 31.02.2025 -> null', parseDateText('31.02.2025') === null);
check('дата: текст -> null', parseDateText('abc') === null);

const importCats = [
  { id: 1, section: 'car', name: 'Топливо', kind: 'fuel' },
  { id: 2, section: 'car', name: 'Ремонт', kind: 'regular' },
  { id: 3, section: 'car', name: 'Шины и диски', kind: 'regular' },
];
const importOpts = { section: 'car', categories: importCats, defaultCategoryId: 2, existingRecords: [] };
const sheetCsv = [
  ',,,"9 999 zł",',
  ',Data,,Koszt,Przebieg',
  ',14.03.2025,Wymiana filtra,200 zł,123 000',
  ',14.03.2025,Wymiana uszczelki,100 zł,123 000',
  ',10.04.2025,"Olej, filtr","1 250 zł","246 100"',
  ',01.05.2025,Opony,"1 200,50 zł","247 000"',
  ',,,,',
  ',,Razem,,',
].join('\n');
const imp = prepareImport(sheetCsv, importOpts);
check('импорт: таблица и колонки распознаны', imp.ok && imp.columns.date === 1 && imp.columns.comment === 2 && imp.columns.amount === 3 && imp.columns.mileage === 4);
check('импорт: 4 записи готовы, ошибок нет', imp.ready.length === 4 && imp.errors.length === 0 && imp.total === 4);
check('импорт: итоговая строка пропущена', imp.skipped === 1);
const firstImported = imp.ready[0];
check('импорт: поля записи', firstImported.date === '2025-03-14' && firstImported.amount === 200 && firstImported.mileage === 123000
  && firstImported.comment === 'Wymiana filtra' && firstImported.category_id === 2 && firstImported.section === 'car'
  && firstImported.currency === 'PLN' && firstImported.amount_base === 200);
check('импорт: запятая внутри кавычек не ломает колонки', imp.ready.some((r) => r.comment === 'Olej, filtr' && r.amount === 1250));
check('импорт: "1 200,50 zł" = 1200.5', imp.ready.some((r) => r.amount === 1200.5));
const again = prepareImport(sheetCsv, { ...importOpts, existingRecords: imp.ready.map((r, i) => ({ ...r, id: i + 1 })) });
check('импорт: повторный импорт — всё дубликаты', again.ready.length === 0 && again.duplicates === 4);
const bad = prepareImport(sheetCsv + '\n,02.05.2025,Ошибка,50 zł,100\n,31.02.2025,Плохая дата,50 zł,300 000\n,03.05.2025,Без пробега,50 zł,', importOpts);
check('импорт: хорошие записи остаются, 3 строки с ошибками', bad.ready.length === 4 && bad.errors.length === 3);
check('импорт: ошибка пробега указывает строку', bad.errors.some((e) => e.startsWith('Строка 9') && e.includes('Пробег')));
check('импорт: ошибка даты указывает строку', bad.errors.some((e) => e.startsWith('Строка 10') && e.includes('Дата')));
const semi = prepareImport('Data;Opis;Koszt;Przebieg\n14.03.2025;Test;"200,50 zł";123000', importOpts);
check('импорт: разделитель ";" определяется сам', semi.ok && semi.ready.length === 1 && semi.ready[0].amount === 200.5 && semi.ready[0].comment === 'Test');
const ru = prepareImport('Дата,Описание,Сумма,Пробег\n14.03.2025,Масло,150,123000', importOpts);
check('импорт: русские заголовки', ru.ok && ru.ready.length === 1 && ru.ready[0].comment === 'Масло');
const withCat = prepareImport('Data,Kategoria,Koszt,Przebieg\n14.03.2025,Шины и диски,400,123000\n15.03.2025,Неизвестная,10,123001\n16.03.2025,Топливо,20,123002', importOpts);
check('импорт: категория из файла по названию', withCat.ready[0].category_id === 3);
check('импорт: неизвестная категория и топливо -> по умолчанию', withCat.ready[1].category_id === 2 && withCat.ready[2].category_id === 2);
check('импорт: нет заголовков -> ошибка', prepareImport('a,b\n1,2', importOpts).ok === false);
check('импорт: описание содержит колонки и пропуск', describeImport(imp).includes('сумма — D') && describeImport(imp).includes('Пропущено'));

// Напоминание о резервной копии
const remindNow = new Date(2026, 9, 31, 12, 0);
const freshIso = new Date(2026, 9, 25, 12).toISOString();
const staleIso = new Date(2026, 9, 10, 12).toISOString();
check('напоминание: записей нет -> нет', getBackupReminder({ recordCount: 0, changes: 5, lastBackupIso: null, now: remindNow }) === null);
check('напоминание: записи есть, копий не было', getBackupReminder({ recordCount: 3, changes: 0, lastBackupIso: null, now: remindNow }).reason === 'never');
check('напоминание: свежая копия, мало изменений -> нет', getBackupReminder({ recordCount: 3, changes: 3, lastBackupIso: freshIso, now: remindNow }) === null);
check('напоминание: 10 изменений', getBackupReminder({ recordCount: 30, changes: 10, lastBackupIso: freshIso, now: remindNow }).reason === 'changes');
const byDays = getBackupReminder({ recordCount: 30, changes: 1, lastBackupIso: staleIso, now: remindNow });
check('напоминание: давно не делали и есть изменения', byDays.reason === 'days' && byDays.days === 21);
check('напоминание: давно, но изменений нет -> нет', getBackupReminder({ recordCount: 30, changes: 0, lastBackupIso: staleIso, now: remindNow }) === null);
check('localDateOf: местная дата метки времени', localDateOf(new Date(2026, 9, 31, 23, 30).toISOString()) === '2026-10-31');

// Статистика
check('niceScale: 870 -> 1000 с шагом 250', niceScale(870).max === 1000 && niceScale(870).step === 250);
check('niceScale: 1234 -> 1500', niceScale(1234).max === 1500);
check('niceScale: ноль не ломается', niceScale(0).max > 0);
check('percentChange: 500 к 800 = -37,5', percentChange(500, 800) === -37.5);
check('percentChange: раньше было 0 -> null', percentChange(5, 0) === null);

const pm = getPeriod('month', '2026-10-15');
check('период "месяц": с 1 по 15 число', pm.from === '2026-10-01' && pm.to === '2026-10-15');
check('сравнение: с 1 по 15 число прошлого месяца', pm.compare.from === '2026-09-01' && pm.compare.to === '2026-09-15');
check('сравнение 31 марта -> до 28 февраля', getPeriod('month', '2026-03-31').compare.to === '2026-02-28');
check('сравнение в январе -> декабрь прошлого года', getPeriod('month', '2026-01-15').compare.from === '2025-12-01' && getPeriod('month', '2026-01-15').compare.to === '2025-12-15');
const py = getPeriod('year', '2026-10-15');
check('период "год": с 1 января по сегодня, сравнение с тем же отрезком прошлого года',
  py.from === '2026-01-01' && py.to === '2026-10-15' && py.compare.from === '2025-01-01' && py.compare.to === '2025-10-15');
check('год: 29 февраля сравнивается с 28 февраля', getPeriod('year', '2028-02-29').compare.to === '2027-02-28');
const pl = getPeriod('lastYear', '2026-10-15');
check('период "прошлый год"', pl.from === '2025-01-01' && pl.to === '2025-12-31' && pl.compare === null);
check('всё время: до 24 месяцев — по месяцам', getPeriod('all', '2026-10-15', { firstDate: '2025-03-14' }).grouping === 'month');
check('всё время: больше 2 лет — по годам', getPeriod('all', '2026-10-15', { firstDate: '2023-01-01' }).grouping === 'year');
check('группы по годам: 2023–2026 = 4', groupRanges('year', '2023-01-01', '2026-10-15').length === 4);
const gm = groupRanges('month', '2026-09-05', '2026-10-15');
check('группы по месяцам: границы обрезаются по периоду', gm.length === 2 && gm[0].from === '2026-09-05' && gm[0].to === '2026-09-30' && gm[1].to === '2026-10-15');
check('группы по месяцам: подписи', gm[0].label === 'сен' && gm[1].label === 'окт');
check('группы за прошлый год: 12 месяцев', groupRanges('month', '2025-01-01', '2025-12-31').length === 12);

const sCats = [{ id: 1, name: 'Топливо', kind: 'fuel' }, { id: 2, name: 'Ремонт', kind: 'regular' }];
const sRecs = [
  { id: 1, date: '2026-09-05', category_id: 1, mileage: 100000, amount: 300 },
  { id: 2, date: '2026-09-12', category_id: 2, mileage: 100300, amount: 500 },
  { id: 3, date: '2026-09-28', category_id: 1, mileage: 100900, amount: 250 },
  { id: 4, date: '2026-10-03', category_id: 1, mileage: 101200, amount: 320 },
  { id: 5, date: '2026-10-10', category_id: 2, mileage: 101500, amount: 180 },
];
const sKind = { 1: 'fuel', 2: 'regular' };
check('пробег за период: стык месяцев делится по дням (101500 − 101020)', getMileageDriven(sRecs, '2026-10-01', '2026-10-15') === 480);
check('пробег за период: первая запись — точка отсчёта', getMileageDriven(sRecs, '2026-09-01', '2026-09-15') === 413);
check('пробег за весь период', getMileageDriven(sRecs, '2000-01-01', '2026-12-31') === 1500);
check('пробег за пустой период = 0', getMileageDriven(sRecs, '2026-11-01', '2026-11-30') === 0);
const sOct = summarize(sRecs, sKind, { from: '2026-10-01', to: '2026-10-15' });
check('итоги месяца: топливо, остальное, всего', sOct.fuel === 320 && sOct.other === 180 && sOct.total === 500 && sOct.count === 2);
check('итоги месяца: стоимость 1000 км без топлива (180 zł на 480 км = 375)', Math.abs(sOct.costPer1000 - 375) < 1e-9);
check('итоги: без пробега стоимость 1000 км не считается', summarize([], sKind, { from: '2026-10-01', to: '2026-10-31' }).costPer1000 === null);
check('итоги: сумма берётся в злотых (amount_base)', summarize([{ id: 9, date: '2026-10-01', category_id: 2, mileage: 1, amount: 100, amount_base: 390 }], sKind, { from: '2026-10-01', to: '2026-10-31' }).other === 390);
const cum = cumulativeByDay(sRecs, 2026, 10, 15);
check('нарастающим итогом: октябрь', cum.length === 15 && cum[2] === 320 && cum[9] === 500 && cum[14] === 500);
const cumPrev = cumulativeByDay(sRecs, 2026, 9, 30);
check('нарастающим итогом: сентябрь', cumPrev.length === 30 && cumPrev[4] === 300 && cumPrev[11] === 800 && cumPrev[29] === 1050);
const statCats = byCategory(sRecs, sCats, { from: '2026-10-01', to: '2026-10-15' });
check('по категориям: сортировка и доли', statCats.length === 2 && statCats[0].name === 'Топливо' && Math.round(statCats[0].share) === 64 && Math.round(statCats[1].share) === 36);

const mMonth = buildStatsModel({ kind: 'month', records: sRecs, categories: sCats, today: '2026-10-15' });
check('модель "месяц": текущий и прошлый', mMonth.current.total === 500 && mMonth.previous.total === 800 && mMonth.previous.mileage === 413);
check('модель "месяц": график нарастающим итогом', mMonth.chart.type === 'cumulative' && mMonth.chart.current.length === 15 && mMonth.chart.previous.length === 30);
check('модель "месяц": подписи периода', mMonth.rangeText === '1–15 октября 2026' && mMonth.compareText === 'Сравнение: 1–15 сентября 2026');
const mYear = buildStatsModel({ kind: 'year', records: sRecs, categories: sCats, today: '2026-10-15' });
check('модель "год": 10 месяцев, сентябрь и октябрь', mYear.groups.length === 10 && mYear.groups[8].total === 1050 && mYear.groups[8].mileage === 1020 && mYear.groups[9].total === 500 && mYear.groups[9].mileage === 480);
check('модель "год": пробег за год', mYear.current.mileage === 1500 && mYear.chart.type === 'bars');
const mLast = buildStatsModel({ kind: 'lastYear', records: sRecs, categories: sCats, today: '2026-10-15' });
check('модель "прошлый год": 12 месяцев, данных нет', mLast.groups.length === 12 && mLast.isEmpty === true);
const mAll = buildStatsModel({ kind: 'all', records: sRecs, categories: sCats, today: '2026-10-15' });
check('модель "всё время": по месяцам, 2 столбика', mAll.grouping === 'month' && mAll.chart.labels.join() === 'сен,окт' && mAll.current.total === 1550);
check('модель "всё время" без записей', buildStatsModel({ kind: 'all', records: [], categories: sCats, today: '2026-10-15' }).isEmpty === true);

// Выбор месяца
const pSep = getPeriod('month', '2026-10-15', { month: '2026-09' });
check('выбор месяца: прошедший месяц целиком', pSep.from === '2026-09-01' && pSep.to === '2026-09-30' && pSep.title === 'Сентябрь 2026');
check('выбор месяца: сравнение с предыдущим целиком', pSep.compare.from === '2026-08-01' && pSep.compare.to === '2026-08-31');
check('выбор месяца: текущий месяц как и раньше', getPeriod('month', '2026-10-15', { month: '2026-10' }).to === '2026-10-15');
check('выбор месяца: будущий месяц заменяется текущим', getPeriod('month', '2026-10-15', { month: '2027-03' }).from === '2026-10-01');
check('выбор месяца: январь сравнивается с декабрём', getPeriod('month', '2026-10-15', { month: '2026-01' }).compare.from === '2025-12-01' && getPeriod('month', '2026-10-15', { month: '2026-01' }).compare.to === '2025-12-31');
check('выбор месяца: мусор вместо месяца игнорируется', getPeriod('month', '2026-10-15', { month: 'abc' }).from === '2026-10-01');
check('shiftMonth: назад через границу года', shiftMonth('2026-01', -1) === '2025-12');
check('shiftMonth: вперёд через границу года', shiftMonth('2026-12', 1) === '2027-01');
const mSep = buildStatsModel({ kind: 'month', month: '2026-09', records: sRecs, categories: sCats, today: '2026-10-15' });
check('сентябрь: итоги и пробег', mSep.current.total === 1050 && mSep.current.mileage === 1020 && mSep.previous.count === 0);
check('сентябрь: график на весь месяц и август', mSep.chart.current.length === 30 && mSep.chart.previous.length === 31);
check('сентябрь: стрелки — назад нельзя (первая запись), вперёд можно', mSep.monthNav.canPrev === false && mSep.monthNav.canNext === true && mSep.monthNav.nextMonth === '2026-10');
check('октябрь: стрелки — назад можно, вперёд нельзя', mMonth.monthNav.canPrev === true && mMonth.monthNav.canNext === false && mMonth.monthNav.prevMonth === '2026-09');
check('стрелок нет вне режима "месяц"', mYear.monthNav === null);

// Журнал по категориям
const hCats = [
  { id: 1, name: 'Топливо', kind: 'fuel' },
  { id: 2, name: 'Ремонт', kind: 'regular' },
  { id: 3, name: 'Шины', kind: 'regular' },
  { id: 4, name: 'Старая', kind: 'regular', archived: true },
  { id: 5, name: 'Скрытая пустая', kind: 'regular', archived: true },
];
const hRecs = [
  { id: 1, date: '2026-03-10', category_id: 2, mileage: 100500, amount: 200, comment: 'Колодки' },
  { id: 2, date: '2026-03-01', category_id: 1, mileage: 100000, amount: 300 },
  { id: 3, date: '2026-02-05', category_id: 2, mileage: 99000, amount: 150, comment: 'Масло' },
  { id: 4, date: '2026-03-10', category_id: 3, mileage: 100500, amount: 800 },
  { id: 5, date: '2026-01-20', category_id: 4, mileage: 98000, amount: 50, comment: 'Мойка' },
  { id: 6, date: '2026-04-01', category_id: 99, mileage: 101000, amount: 10 },
];
const hOptions = getHistoryOptions(hCats, hRecs);
check('журнал: список — Все, Топливо, Все кроме топлива, затем категории (без скрытых пустых)', hOptions.map((o) => o.label).join('|') === 'Все|Топливо|Все, кроме топлива|Ремонт|Шины|Старая (скрыта)');
check('журнал: по умолчанию «Все» — первый пункт', hOptions[0].value === 'all');
const hAll = buildHistory({ records: hRecs, categories: hCats, selection: 'all' });
check('журнал "Все": топливо входит, от новых к старым', hAll.items.map((i) => i.id).join() === '6,4,1,2,3,5');
check('журнал "Все": при одной дате выше запись, внесённая позже', hAll.items.findIndex((i) => i.id === 4) < hAll.items.findIndex((i) => i.id === 1));
check('журнал "Все": подписи категорий и "Без категории"', hAll.showCategory === true && hAll.items[0].categoryName === 'Без категории' && hAll.items[5].categoryName === 'Старая');
check('журнал: поля записи', hAll.items[4].date === '2026-02-05' && hAll.items[4].mileage === 99000 && hAll.items[4].amount === 150 && hAll.items[4].comment === 'Масло');
check('журнал: пустой комментарий', hAll.items[1].comment === '');
check('журнал "Все": сумма и количество', hAll.count === 6 && hAll.total === 1510);
const hNonFuel = buildHistory({ records: hRecs, categories: hCats, selection: 'nonfuel' });
check('журнал "Все, кроме топлива": топлива нет', hNonFuel.items.map((i) => i.id).join() === '6,4,1,3,5' && hNonFuel.total === 1210 && hNonFuel.showCategory === true);
const hFuel = buildHistory({ records: hRecs, categories: hCats, selection: 'fuel' });
check('журнал "Топливо": только заправки', hFuel.items.map((i) => i.id).join() === '2' && hFuel.total === 300 && hFuel.showCategory === false);
const hRepair = buildHistory({ records: hRecs, categories: hCats, selection: '2' });
check('журнал по категории: только она, свежие сверху', hRepair.items.map((i) => i.id).join() === '1,3' && hRepair.showCategory === false && hRepair.total === 350);
check('журнал: одна категория топлива отдельным пунктом не дублируется', hOptions.filter((o) => o.label === 'Топливо').length === 1);
check('журнал: если категорий топлива несколько, каждая выбирается отдельно', (() => {
  const cats = [...hCats, { id: 6, name: 'Газ', kind: 'fuel' }];
  return getHistoryOptions(cats, hRecs).some((o) => o.value === '1') && getHistoryOptions(cats, hRecs).some((o) => o.value === '6');
})());
check('журнал: литры попадают в запись', buildHistory({ records: [{ id: 9, date: '2026-05-01', category_id: 1, mileage: 1, amount: 10, liters: 5.5 }], categories: hCats, selection: 'fuel' }).items[0].liters === 5.5);

// Пустая форма: одна подсказка вместо красных ошибок
check('пустая форма: пробег и сумма', describeMissingFields({ mileage: 'x', amount: 'y' }) === 'Введите пробег и сумму');
check('пустая форма: пробег, сумма и литры', describeMissingFields({ mileage: 'x', amount: 'y', liters: 'z' }) === 'Введите пробег, сумму и литры');
check('пустая форма: одно поле', describeMissingFields({ amount: 'y' }) === 'Введите сумму');
check('пустая форма: ошибка даты — обычные ошибки', describeMissingFields({ date: 'x', mileage: 'y' }) === null);
check('пустая форма: нет ошибок — null', describeMissingFields({}) === null);

// Свайп экрана: переключение вкладок
check('свайп: рано судить об оси', lockAxis(4, 3) === null);
check('свайп: горизонтальное движение — ось x', lockAxis(-14, 3) === 'x' && lockAxis(12, 8) === 'x');
check('свайп: вертикальное движение — прокрутка', lockAxis(4, 15) === 'y' && lockAxis(10, 14) === 'y');
const dir = (dx, extra = {}) => swipeDirection({ dx, ms: 300, startX: 200, screenWidth: 390, ...extra });
check('свайп: влево — следующий экран, вправо — предыдущий', dir(-60) === 'next' && dir(60) === 'prev');
check('свайп: пока палец не прошёл 50 px, экран не переключается', dir(-45) === null && dir(30) === null);
check('свайп: быстрый короткий щелчок засчитывается только после отпускания', dir(-35, { ms: 60 }) === null && dir(-35, { ms: 60, released: true }) === 'next');
check('свайп: медленное короткое движение — не щелчок', dir(-35, { ms: 500, released: true }) === null);
check('свайп: слишком короткий щелчок не считается', dir(-20, { ms: 20, released: true }) === null);
check('свайп: от самого края экрана не срабатывает', dir(120, { startX: 8 }) === null && dir(-120, { startX: 385 }) === null);
const tabOrder = ['entry', 'history', 'stats'];
check('вкладки: влево с «Ввода» — «Журнал»', neighborTab(tabOrder, 'entry', 'next') === 'history');
check('вкладки: вправо со «Статистики» — «Журнал»', neighborTab(tabOrder, 'stats', 'prev') === 'history');
check('вкладки: за краем ничего нет', neighborTab(tabOrder, 'stats', 'next') === null && neighborTab(tabOrder, 'entry', 'prev') === null);
check('вкладки: неизвестная вкладка — ничего', neighborTab(tabOrder, 'x', 'next') === null);

// Разбор чека. Тексты ниже — настоящий вывод распознавания (Tesseract) на зашумлённых снимках
// выдуманных чеков: с потерянными польскими буквами и опечатками ("zt", "Zaptacono", "Przyktadowa").
const RECEIPTS = {
  "orlen": "ORLEN\n\nStacja Paliw nr 1234\n\nul. Przyktadowa 5, 00-001 Warszawa\nNIP 123-456-78-90\n\nPARAGON FISKALNY\n\n2025-03-14 18:42 Nr 012345\nPB95\n\n35,420 l x 6,290 222,78 A\nSPRZEDAZ OPODATKOWANA A 222,78\nPTU A 23,00% 41,66\nSUMA PTU A 41,66\nSUMA PLN 222,78\nKarta ptatnicza 222,78\nReszta 0,00\n",
  "sklep": "BIEDRONKA 1234\n\nJMP S.A. NIP 779-10-11-327\n\nPARAGON FISKALNY\n\nChleb pszenny 1 x 4,29 4,29 C\nMleko 3,2% 2 x 3,49 6,98 C\nSer z6tty 1x 12,99 12,99 C\nWoda 1,51 3 x 1,99 5,97 A\nSPRZEDAZ OPODATKOWANA A 5,97\nSPRZEDAZ OPODATKOWANA C 24,26\nPTU A 23% ih al72\nPTU C 5% 1,16\nSUMA PTU 2,28\nSUMA PLN 30,23\nGotowka 50,00\nReszta 19,77\n14.03.2025 12:31\n",
  "myjnia": "MYJNIA BEZDOTYKOWA BLASK\n\nul. Wodna 3, Poznan\n\nData: 20.03.2025 11:05\n\nProgram 3 - piana aktywna 25,00\nRAZEM 25,00 zt\nZaptacono karta 25,00\n",
  "serwis": "AUTO SERWIS KOWALSKI\n\nFAKTURA / PARAGON\n\nData sprzedazy: 05.04.2025\n\nWymiana oleju silnikowego 1x 180,00\nFiltr oleju 1x 45,00\nFiltr powietrza 1x 60,00\nWartos¢é netto 231,71\nVAT 23% 53,29\nDo zaptaty: 285,00 PLN\n",
  "bp": "BP Warszawa Zoliborz\nPARAGON FISKALNY #4821\n09-04-2025 07:15\n\nDiesel Ultimate\n\nIlosé: 42.15 L\n\nCena: 6.49 PLN/L\nWartosé: 273.55 PLN\nRAZEM 273,55\n\nKARTA 273,55\n",
  "eur": "PARKHAUS CENTRAL\n\nDate: 12/06/2025 16:20\nParking 3h 8.50\nService fee 1.00\nTOTAL EUR 9.50\nPaid by card 9.50\n"
};

const rCats = [
  { id: 1, name: 'Топливо', kind: 'fuel' }, { id: 2, name: 'ТО (масло, фильтры)', kind: 'regular' }, { id: 3, name: 'Ремонт', kind: 'regular' },
  { id: 4, name: 'Шины и диски', kind: 'regular' }, { id: 5, name: 'Мойка и уход', kind: 'regular' }, { id: 6, name: 'Страховка', kind: 'regular' },
  { id: 7, name: 'Парковка и платные дороги', kind: 'regular' }, { id: 8, name: 'Прочее', kind: 'regular' },
];
const rOpts = { today: '2026-11-02', categories: rCats };
const rp = (text, extra = {}) => parseReceipt(text, { ...rOpts, ...extra });

const rOrlen = rp(RECEIPTS.orlen);
check('чек Orlen: сумма по слову SUMA', rOrlen.amount === 222.78 && rOrlen.amountSource === 'keyword');
check('чек Orlen: литры и цена (литры × цена = сумма)', rOrlen.liters === 35.42 && rOrlen.pricePerLiter === 6.29);
check('чек Orlen: дата, место, топливо', rOrlen.date === '2025-03-14' && rOrlen.merchant === 'Orlen' && rOrlen.isFuel === true);
check('чек Orlen: категория "Топливо"', rOrlen.categoryId === 1 && rOrlen.warnings.length === 0);
const rShop = rp(RECEIPTS.sklep);
check('чек магазина: сумма не путается со сдачей, наличными и налогом', rShop.amount === 30.23);
check('чек магазина: не топливо, литров нет, категории нет', rShop.isFuel === false && rShop.liters === null && rShop.categoryId === null);
check('чек магазина: дата в конце чека, название без номера', rShop.date === '2025-03-14' && rShop.merchant === 'Biedronka');
const rWash = rp(RECEIPTS.myjnia);
check('чек мойки: сумма, дата, категория "Мойка"', rWash.amount === 25 && rWash.date === '2025-03-20' && rWash.categoryId === 5);
const rService = rp(RECEIPTS.serwis);
check('чек сервиса: "Do zaptaty" с опечаткой, а не нетто и позиции', rService.amount === 285 && rService.date === '2025-04-05');
check('чек сервиса: категория "ТО" по словам про масло и фильтры', rService.categoryId === 2);
const rBp = rp(RECEIPTS.bp);
check('чек BP: литры и цена на разных строках, "Ilosc" с ошибкой', rBp.liters === 42.15 && rBp.pricePerLiter === 6.49 && rBp.amount === 273.55);
check('чек BP: дата ДД-ММ-ГГГГ и категория "Топливо"', rBp.date === '2025-04-09' && rBp.categoryId === 1);
const rEur = rp(RECEIPTS.eur);
check('чек в евро: сумма с точкой, валюта, предупреждение', rEur.amount === 9.5 && rEur.currency === 'EUR' && rEur.warnings.some((w) => w.includes('EUR')));
check('чек в евро: дата ДД/ММ/ГГГГ и категория "Парковка"', rEur.date === '2025-06-12' && rEur.categoryId === 7);

// Особые случаи
const noKeywords = rp('Sklep\n12.03.2025\nBulka 3,50\nSok 7,20');
check('без слов-подсказок: берётся самое большое число и выводится предупреждение', noKeywords.amount === 7.2 && noKeywords.amountSource === 'largest' && noKeywords.warnings.length > 0);
check('сумма на следующей строке после "DO ZAPŁATY"', rp('DO ZAPŁATY\n150,00 PLN').amount === 150);
check('сумма с пробелом-разрядом', rp('RAZEM 1 234,56 zł').amount === 1234.56);
check('число с тремя знаками (литры, цена) не считается суммой', rp('35,420 l x 6,290').amount === null);
check('проценты и даты не считаются суммой', rp('PTU A 23,00% 14.03.2025').amount === null);
check('цифры, заменённые буквами в дате (2O25-O3-l4)', rp('RAZEM 10,00\nData: 2O25-O3-l4').date === '2025-03-14');
check('будущая дата не принимается', rp('RAZEM 10,00\n31.12.2026').date === null && rp('RAZEM 10,00\n31.12.2026').warnings.some((w) => w.includes('позже')));
check('вес (кг) не принимается за литры', rp('Szynka 1,250 kg x 39,90 = 49,88\nRAZEM 49,88').isFuel === false);
check('бутылка воды (1,5l) не делает чек заправкой', rp('Woda 1,5l 2 x 1,99 3,98\nRAZEM 3,98').isFuel === false);
check('заправка без бренда: литры × цена = сумма', (() => { const r = rp('PB95\n35,420 l 6,290 222,80 A\nRAZEM 222,80'); return r.isFuel && r.liters === 35.42; })());
check('пустой текст: ничего не найдено, есть предупреждения', (() => { const r = rp(''); return r.amount === null && r.date === null && r.warnings.length >= 2; })());
check('скрытая категория не предлагается', rp(RECEIPTS.myjnia, { categories: rCats.map((c) => (c.id === 5 ? { ...c, archived: true } : c)) }).categoryId === null);
check('нет категории "Топливо" — не предлагаем', rp(RECEIPTS.orlen, { categories: rCats.filter((c) => c.kind !== 'fuel') }).categoryId === null);

// ocr.js (сам запуск распознавания проверяется на телефоне; здесь только чистые функции)
check('fitSize: маленькое фото не увеличивается', (() => { const s = fitSize(800, 1200); return s.width === 800 && s.height === 1200 && s.scale === 1; })());
check('fitSize: большое фото укладывается в лимит пикселей', (() => { const s = fitSize(4000, 3000); return s.width * s.height <= 4_000_000 * 1.01; })());
check('fitSize: пропорции сохраняются', (() => { const s = fitSize(4000, 3000); return Math.abs(s.width / s.height - 4 / 3) < 0.01; })());
check('fitSize: длинная узкая панорама чека не сжимается в точку', (() => { const s = fitSize(1000, 8000); return s.height <= 3000 && s.width >= 300; })());
check('enhanceGray: растягивает контраст бледного фото', (() => {
  const px = new Uint8ClampedArray(400); // 100 пикселей: половина серых 100, половина 150
  for (let p = 0; p < 100; p++) { const v = p < 50 ? 100 : 150; px.set([v, v, v, 255], p * 4); }
  const r = enhanceGray(px);
  return r.stretched && px[0] === 0 && px[99 * 4] === 255;
})());
check('enhanceGray: одноцветное фото не растягивается и не ломается', (() => {
  const px = new Uint8ClampedArray(40).fill(128);
  const r = enhanceGray(px);
  return !r.stretched && px[0] === 128 && px[3] === 255;
})());
check('enhanceGray: цвет превращается в оттенки серого', (() => {
  const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]);
  enhanceGray(px);
  return px[0] === px[1] && px[1] === px[2] && px[4] === px[5] && px[5] === px[6];
})());
check('describeOcrStatus: чтение показывает проценты', describeOcrStatus('recognizing text', 0.456) === 'Читаю чек… 46%');
check('describeOcrStatus: неизвестный статус скрывается', describeOcrStatus('что-то новое', 0.5) === null);
check('describeOcrError: отмена не показывается', describeOcrError(new OcrError('cancelled')) === null);
check('describeOcrError: нет файлов — указывает на README', describeOcrError(new OcrError('missing-files')).includes('libs/ocr'));
check('describeOcrError: неизвестная ошибка содержит текст ошибки', describeOcrError(new Error('boom')).includes('boom'));
check('describeOcrError: ошибка-строка не ломает функцию', typeof describeOcrError('сбой сети') === 'string');

// Настоящий вывод Tesseract по фото чека (итог в строке SUMA прочитан неверно: 300.58 вместо 305.57)
const ORLEN_OCR = `PARAGON FISKALNY
STACJA PALIW ORLEN NR 4102
ul. Marszałkowska 100, 00-001. Warszawa

2026-11-04 08:30            Wydruk 000142
1. BENZYNA PB95

42.50 | x 6.59 zł             280.08 A
2. KAWA ESPRESSO 200ML

1.00 szt x 11.99 zł            11,99 A
3. HOT DOG GIGANTE                W

1.00 szt x 13.50 zł            13.50 A
SUMA PLN             300.58
Forma płatności:
Karta płatnicza                    305.57
Rozliczenie podatku PTU:

PTU A 23,00%          57.14        54 43
BDO: 000012345                         4567`;
const orlenOcr = rp(ORLEN_OCR, { today: '2026-11-04' });
check('только топливо: сумма строки бензина (280,08), а не итог чека с кофе и хот-догом', orlenOcr.amount === 280.08 && orlenOcr.amountSource === 'fuel-line');
check('только топливо: литры, дата и категория с того же чека найдены', orlenOcr.liters === 42.5 && orlenOcr.date === '2026-11-04' && orlenOcr.isFuel);
check('только топливо: есть пометка о других покупках', orlenOcr.warnings.some((w) => w.includes('другие покупки')));
check('только топливо: ошибка в итоге не влияет на сумму топлива', rp(ORLEN_OCR.replace('300.58', '999.99'), { today: '2026-11-04' }).amount === 280.08);
check('только топливо: чек без другого — пометки о покупках нет', (() => {
  const r = rp('STACJA ORLEN\n2026-11-04\nBENZYNA PB95\n35,42 l x 6,29 zł 222,80 A\nSUMA PLN 222,80', { today: '2026-11-04' });
  return r.amount === 222.8 && r.liters === 35.42 && r.warnings.length === 0;
})());
check('штучный товар (szt) не принимается за топливо', (() => { const r = rp('STACJA ORLEN\n2,00 szt x 5,00 zł 10,00 A\nRAZEM 10,00'); return r.liters === null; })());
check('две строки топлива: предупреждение', (() => {
  const r = rp('STACJA ORLEN\nBENZYNA PB95\n10,00 l x 6,00 zł 60,00 A\nBENZYNA PB95\n20,00 l x 6,00 zł 120,00 A\nRAZEM 180,00');
  return r.warnings.some((w) => w.includes('несколько строк'));
})());

// Сверка итогов на обычном (не топливном) чеке: итог в строке SUMA прочитан неверно
const SHOP_OCR = `BIEDRONKA 1234
2026-11-04
Chleb 1 szt x 4.50 4.50 A
Mleko 2 szt x 3.00 6.00 A
SUMA PLN 10.80
Forma płatności:
Karta płatnicza 10.50`;
const shop = rp(SHOP_OCR, { today: '2026-11-04' });
check('сверка: итог и оплата расходятся, побеждает совпадающий с позициями', shop.amount === 10.5 && shop.amountSource === 'reconciled');
check('сверка: предупреждение содержит оба числа', shop.warnings.some((w) => w.includes('10,80') && w.includes('10,50')));
check('сверка: без расхождений предупреждений нет', rp(SHOP_OCR.replace('10.80', '10.50'), { today: '2026-11-04' }).warnings.length === 0);
check('сверка: обе строки одинаково неверны — предупреждение о несходстве с позициями', (() => {
  const r = rp(SHOP_OCR.replace('10.80', '10.20').replace('10.50', '10.20'), { today: '2026-11-04' });
  return r.amount === 10.2 && r.warnings.some((w) => w.includes('не сошёлся'));
})());
check('сверка: расхождение без позиций — берётся итог с предупреждением', (() => {
  const r = rp('SUMA 100,00\nKarta płatnicza 120,00');
  return r.amount === 100 && r.warnings.some((w) => w.includes('разные итоги'));
})());

// Вывод

// ---------- Поездки ----------
const tripOk = { name: ' Берлин ', date_from: '2026-10-12', date_to: '2026-10-18', currency: 'EUR', rate: '4,32' };
const tv = validateTrip(tripOk);
check('поездка: верная проходит, имя без пробелов, курс числом', tv.ok && tv.trip.name === 'Берлин' && tv.trip.rate === 4.32);
check('поездка: id сохраняется при изменении', validateTrip({ ...tripOk, id: 7 }).trip.id === 7);
check('поездка: пустое имя -> ошибка', validateTrip({ ...tripOk, name: '  ' }).errors.name);
check('поездка: имя длиннее 60 -> ошибка', validateTrip({ ...tripOk, name: 'а'.repeat(61) }).errors.name);
check('поездка: нет дат -> ошибки', validateTrip({ ...tripOk, date_from: '', date_to: '' }).errors.date_from && validateTrip({ ...tripOk, date_to: '' }).errors.date_to);
check('поездка: 30 февраля -> ошибка', validateTrip({ ...tripOk, date_from: '2026-02-30' }).errors.date_from);
check('поездка: конец раньше начала -> ошибка', validateTrip({ ...tripOk, date_to: '2026-10-01' }).errors.date_to);
check('поездка: один день допустим', validateTrip({ ...tripOk, date_to: '2026-10-12' }).ok);
check('поездка: чужая валюта -> ошибка', validateTrip({ ...tripOk, currency: 'XXX' }).errors.currency);
check('поездка: валюта не злотые без курса -> ошибка', validateTrip({ ...tripOk, rate: '' }).errors.rate);
check('поездка: нулевой курс -> ошибка', validateTrip({ ...tripOk, rate: '0' }).errors.rate);
check('поездка: в злотых курс 1 и вводить не нужно', validateTrip({ ...tripOk, currency: 'PLN', rate: '' }).trip.rate === 1);

const trip = { id: 1, name: 'Берлин', date_from: '2026-10-12', date_to: '2026-10-18', currency: 'EUR', rate: 4.32 };
const tCat = { id: 10, section: 'travel', name: 'Еда', kind: 'regular' };
const eOk = { date: '2026-10-13', amount: '45', currency: 'EUR', rate: '4,32', comment: ' кафе ' };
const ev = validateTripExpense(eOk, tCat, trip);
check('расход: верный проходит', ev.ok && ev.expense.trip_id === 1 && ev.expense.category_id === 10 && ev.expense.comment === 'кафе');
check('расход: сумма в злотых по курсу (45 × 4,32 = 194,40)', ev.expense.amount_base === 194.4 && ev.expense.amount === 45);
check('расход: в злотых курс 1, amount_base = amount', validateTripExpense({ ...eOk, currency: 'PLN', rate: '' }, tCat, trip).expense.amount_base === 45);
check('расход: id сохраняется', validateTripExpense({ ...eOk, id: 5 }, tCat, trip).expense.id === 5);
check('расход: без категории -> ошибка', validateTripExpense(eOk, undefined, trip).errors.category);
check('расход: без поездки -> ошибка', validateTripExpense(eOk, tCat, undefined).errors.trip);
check('расход: пустая сумма и нулевая -> ошибки', validateTripExpense({ ...eOk, amount: '' }, tCat, trip).errors.amount && validateTripExpense({ ...eOk, amount: '0' }, tCat, trip).errors.amount);
check('расход: будущая дата -> ошибка', validateTripExpense({ ...eOk, date: '2999-01-01' }, tCat, trip).errors.date);
check('расход: валюта не злотые без курса -> ошибка', validateTripExpense({ ...eOk, rate: '' }, tCat, trip).errors.rate);
check('расход: комментарий длиннее 200 -> ошибка', validateTripExpense({ ...eOk, comment: 'я'.repeat(201) }, tCat, trip).errors.comment);
check('расход: округление копеек (10,03 × 4,3333 = 43,46)', validateTripExpense({ ...eOk, amount: '10,03', rate: '4,3333' }, tCat, trip).expense.amount_base === 43.46);

check('курс по умолчанию: злотые = 1', defaultRateFor('PLN', trip, []).rate === 1);
check('курс по умолчанию: валюта поездки -> курс поездки', defaultRateFor('EUR', trip, []).source === 'trip' && defaultRateFor('EUR', trip, []).rate === 4.32);
const prior = [{ id: 1, currency: 'USD', rate: 3.9, date: '2026-05-01' }, { id: 2, currency: 'USD', rate: 4.0, date: '2026-06-01' }];
check('курс по умолчанию: иная валюта -> последний использованный', defaultRateFor('USD', trip, prior).rate === 4.0 && defaultRateFor('USD', trip, prior).source === 'last');
check('курс по умолчанию: курса не было -> null', defaultRateFor('GBP', trip, prior) === null);
check('дата расхода: во время поездки — сегодня', defaultExpenseDate(trip, '2026-10-14') === '2026-10-14');
check('дата расхода: после поездки — её последний день', defaultExpenseDate(trip, '2026-11-18') === '2026-10-18');
check('дата расхода: до поездки — сегодня', defaultExpenseDate(trip, '2026-10-01') === '2026-10-01');

check('дней в поездке включительно: 12–18 = 7', tripDays(trip) === 7);
check('дней в поездке: один день = 1', tripDays({ date_from: '2026-10-12', date_to: '2026-10-12' }) === 1);
check('дней в поездке: через смену времени (25–28 окт) = 4', tripDays({ date_from: '2026-10-25', date_to: '2026-10-28' }) === 4);
check('дней в поездке: через границу года', tripDays({ date_from: '2026-12-30', date_to: '2027-01-02' }) === 4);

const tExp = [
  { id: 1, trip_id: 1, date: '2026-10-12', category_id: 10, amount_base: 100.1 },
  { id: 2, trip_id: 1, date: '2026-10-13', category_id: 11, amount_base: 300.2 },
  { id: 3, trip_id: 1, date: '2026-10-13', category_id: 10, amount_base: 49.9 },
  { id: 4, trip_id: 2, date: '2026-09-01', category_id: 10, amount_base: 999 },
];
const sm = summarizeTrip(trip, tExp.filter((e) => e.trip_id === 1), [tCat, { id: 11, name: 'Жильё' }]);
check('итоги: сумма и число расходов', sm.total === 450.2 && sm.count === 3);
check('итоги: категории от большей суммы к меньшей', sm.byCategory[0].name === 'Жильё' && sm.byCategory[0].total === 300.2 && sm.byCategory[1].total === 150);
check('итоги: доли в сумме дают 1', Math.abs(sm.byCategory.reduce((a, c) => a + c.share, 0) - 1) < 1e-9);
check('итоги: в день (450,2 / 7)', sm.perDay === 64.31);
check('итоги: пустая поездка', summarizeTrip(trip, [], []).total === 0 && summarizeTrip(trip, [], []).byCategory.length === 0);
check('итоги: неизвестная категория подписывается', summarizeTrip(trip, [{ id: 9, category_id: 99, amount_base: 5 }], []).byCategory[0].name === 'Без категории');

const list = buildTripList([trip, { id: 2, name: 'Прага', date_from: '2026-09-01', date_to: '2026-09-03', currency: 'CZK', rate: 0.18 }, { id: 3, name: 'Рим', date_from: '2026-11-01', date_to: '2026-11-05', currency: 'EUR', rate: 4.3 }], tExp);
check('список: новые поездки сверху', list.map((i) => i.trip.name).join() === 'Рим,Берлин,Прага');
check('список: суммы только своих расходов', list[1].total === 450.2 && list[2].total === 999 && list[0].total === 0 && list[0].count === 0);
check('расходы: новые сверху, при равной дате — позднее добавленные', sortExpenses(tExp).map((e) => e.id).join() === '3,2,1,4');

check('даты: в одном месяце', formatTripDates('2026-10-12', '2026-10-18') === '12–18 окт 2026');
check('даты: через месяц', formatTripDates('2026-10-28', '2026-11-03') === '28 окт – 3 ноя 2026');
check('даты: через год', formatTripDates('2026-12-28', '2027-01-03') === '28 дек 2026 – 3 янв 2027');
check('даты: один день', formatTripDates('2026-10-12', '2026-10-12') === '12 окт 2026');
check('предпросмотр: 45 EUR по 4,32 = 194,4', previewBase('45', '4,32', 'EUR') === 194.4);
check('предпросмотр: в злотых курс не нужен', previewBase('45', '', 'PLN') === 45);
check('предпросмотр: нет курса или суммы -> null', previewBase('45', '', 'EUR') === null && previewBase('', '4,3', 'EUR') === null && previewBase('abc', '4,3', 'EUR') === null);

// Копия с поездками
const tBackupCats = [{ id: 1, section: 'car', name: 'Топливо', kind: 'fuel' }, { id: 10, section: 'travel', name: 'Еда', kind: 'regular' }];
const tBackup = buildBackup(tBackupCats, [], new Date('2026-11-18T10:00:00Z'), {
  trips: [{ ...trip }],
  tripExpenses: [{ id: 1, trip_id: 1, date: '2026-10-13', category_id: 10, amount: 45, currency: 'EUR', rate: 4.32, amount_base: 194.4, comment: '' }],
});
const tCheck = validateBackup(JSON.parse(JSON.stringify(tBackup)), { requiredSection: 'car' });
check('копия с поездками: проходит проверку и считает их', tCheck.ok && tCheck.summary.trips === 1 && tCheck.summary.tripExpenses === 1);
check('копия формата 1 (без поездок) всё ещё читается', validateBackup({ ...backup, schemaVersion: 1, trips: undefined, tripExpenses: undefined }, { requiredSection: 'car' }).ok);
check('копия: расход с неизвестной поездкой -> ошибка', !validateBackup({ ...tBackup, tripExpenses: [{ ...tBackup.tripExpenses[0], trip_id: 99 }] }).ok);
check('копия: расход с неизвестной категорией -> ошибка', !validateBackup({ ...tBackup, tripExpenses: [{ ...tBackup.tripExpenses[0], category_id: 99 }] }).ok);
check('копия: поездка с концом раньше начала -> ошибка', !validateBackup({ ...tBackup, trips: [{ ...trip, date_to: '2026-10-01' }] }).ok);
check('копия: повтор id поездки -> ошибка', !validateBackup({ ...tBackup, trips: [trip, trip] }).ok);
check('копия: расход с нулевым курсом -> ошибка', !validateBackup({ ...tBackup, tripExpenses: [{ ...tBackup.tripExpenses[0], rate: 0 }] }).ok);
check('копия: поездки не списком -> ошибка', !validateBackup({ ...tBackup, trips: 'x' }).ok);

// ---------- Ежедневные расходы (daily.js) ----------
const dCats = [
  { id: 20, section: 'daily', name: 'Продукты', kind: 'regular' },
  { id: 21, section: 'daily', name: 'Транспорт', kind: 'regular' },
  { id: 22, section: 'daily', name: 'Дети', kind: 'regular' },
];
const dToday = '2026-11-29';
const dInput = { date: '2026-11-28', amount: '45,5', comment: '  хлеб  ' };

const dOk = validateDailyExpense(dInput, dCats[0], dToday);
check('расход: верный ввод проходит, комментарий обрезан', dOk.ok && dOk.expense.amount === 45.5 && dOk.expense.comment === 'хлеб' && dOk.expense.category_id === 20 && dOk.expense.date === '2026-11-28');
check('расход: без id при добавлении', !('id' in dOk.expense));
check('расход: id сохраняется при изменении', validateDailyExpense({ ...dInput, id: 7 }, dCats[0], dToday).expense.id === 7);
check('расход: пустая сумма -> ошибка', validateDailyExpense({ ...dInput, amount: '' }, dCats[0], dToday).errors.amount !== undefined);
check('расход: буквы в сумме -> ошибка', validateDailyExpense({ ...dInput, amount: 'abc' }, dCats[0], dToday).errors.amount !== undefined);
check('расход: минус -> ошибка', validateDailyExpense({ ...dInput, amount: '-5' }, dCats[0], dToday).errors.amount !== undefined);
check('расход: ноль -> ошибка', validateDailyExpense({ ...dInput, amount: '0' }, dCats[0], dToday).errors.amount === 'Сумма должна быть больше 0');
check('расход: три знака после запятой -> ошибка', validateDailyExpense({ ...dInput, amount: '1,234' }, dCats[0], dToday).errors.amount === 'Не больше двух знаков после запятой');
check('расход: два знака можно', validateDailyExpense({ ...dInput, amount: '1,23' }, dCats[0], dToday).ok);
check('расход: пробелы-разряды понимает', validateDailyExpense({ ...dInput, amount: '1\u00A0250,5' }, dCats[0], dToday).expense.amount === 1250.5);
check('расход: слишком большая сумма -> ошибка', validateDailyExpense({ ...dInput, amount: '1000001' }, dCats[0], dToday).errors.amount !== undefined);
check('расход: миллион ровно можно', validateDailyExpense({ ...dInput, amount: '1000000' }, dCats[0], dToday).ok);
check('расход: без категории -> ошибка', validateDailyExpense(dInput, undefined, dToday).errors.category === 'Выберите категорию');
check('расход: дата в будущем -> ошибка', validateDailyExpense({ ...dInput, date: '2026-11-30' }, dCats[0], dToday).errors.date === 'Дата не может быть в будущем');
check('расход: сегодня можно', validateDailyExpense({ ...dInput, date: dToday }, dCats[0], dToday).ok);
check('расход: несуществующая дата -> ошибка', validateDailyExpense({ ...dInput, date: '2026-02-30' }, dCats[0], dToday).errors.date === 'Неверная дата');
check('расход: пустая дата -> ошибка', validateDailyExpense({ ...dInput, date: '' }, dCats[0], dToday).errors.date === 'Укажите дату');
check('расход: комментарий 200 можно, 201 нельзя', validateDailyExpense({ ...dInput, comment: 'я'.repeat(200) }, dCats[0], dToday).ok && validateDailyExpense({ ...dInput, comment: 'я'.repeat(201) }, dCats[0], dToday).errors.comment !== undefined);
check('расход: все ошибки сразу', Object.keys(validateDailyExpense({ date: '', amount: '', comment: '' }, undefined, dToday).errors).sort().join() === 'amount,category,date');

check('месяц: из даты', monthOf('2026-11-29') === '2026-11');
check('месяц: сдвиг вперёд через год', dailyShiftMonth('2026-12', 1) === '2027-01');
check('месяц: сдвиг назад через год', dailyShiftMonth('2026-01', -1) === '2025-12');
check('месяц: заголовок', formatMonthTitle('2026-11') === 'Ноябрь 2026' && formatMonthTitle('2027-01') === 'Январь 2027');

const dExp = [
  { id: 1, date: '2026-11-03', category_id: 20, amount: 100.1, comment: '' },
  { id: 2, date: '2026-11-10', category_id: 21, amount: 49.9, comment: '' },
  { id: 3, date: '2026-11-10', category_id: 20, amount: 200, comment: '' },
  { id: 4, date: '2026-10-31', category_id: 22, amount: 310, comment: '' },
  { id: 5, date: '2026-10-05', category_id: 20, amount: 40, comment: '' },
];
const dSum = summarizeMonth(dExp, dCats, '2026-11', dToday);
check('итоги месяца: сумма и число расходов', dSum.total === 350 && dSum.count === 3);
check('итоги месяца: категории от большей суммы к меньшей', dSum.byCategory.map((c) => c.name).join() === 'Продукты,Транспорт' && dSum.byCategory[0].total === 300.1);
check('итоги месяца: доли дают 1', Math.abs(dSum.byCategory.reduce((a, c) => a + c.share, 0) - 1) < 1e-9);
check('итоги месяца: среднее считается по сегодняшний день (350 / 29)', dSum.days === 29 && dSum.perDay === 12.07);
const dOct = summarizeMonth(dExp, dCats, '2026-10', dToday);
check('итоги месяца: прошлый месяц целиком (350 / 31)', dOct.total === 350 && dOct.days === 31 && dOct.perDay === 11.29);
check('итоги месяца: февраль 2028 — 29 дней', summarizeMonth([], dCats, '2028-02', dToday).days === 29);
check('итоги месяца: пустой месяц', summarizeMonth(dExp, dCats, '2026-09', dToday).total === 0 && summarizeMonth(dExp, dCats, '2026-09', dToday).byCategory.length === 0);
check('итоги месяца: неизвестная категория подписывается', summarizeMonth([{ id: 9, date: '2026-11-01', category_id: 99, amount: 5 }], dCats, '2026-11', dToday).byCategory[0].name === 'Без категории');
check('месяц: только расходы этого месяца', expensesOfMonth(dExp, '2026-10').length === 2);
check('список: новые сверху, при равной дате позднее добавленные', sortDaily(dExp).map((e) => e.id).join() === '3,2,1,4,5');

const nav = getMonthNav(dExp, '2026-11', dToday);
check('стрелки: в текущем месяце назад можно, вперёд нельзя', nav.canPrev && !nav.canNext && nav.prevMonth === '2026-10' && nav.nextMonth === '2026-12');
check('стрелки: в самом раннем месяце назад нельзя, вперёд можно', !getMonthNav(dExp, '2026-10', dToday).canPrev && getMonthNav(dExp, '2026-10', dToday).canNext);
check('стрелки: без расходов назад нельзя', !getMonthNav([], '2026-11', dToday).canPrev);

check('плитки: частые категории первыми', orderCategories(dCats, dExp).map((c) => c.id).join() === '20,21,22');
check('плитки: при равенстве порядок как в списке', orderCategories(dCats, []).map((c) => c.id).join() === '20,21,22');
check('плитки: список не изменяется', (() => { const copy = [...dCats]; orderCategories(copy, dExp); return copy.map((c) => c.id).join() === '20,21,22'; })());
check('плитки: учитывается частота', orderCategories(dCats, [{ category_id: 22 }, { category_id: 22 }, { category_id: 21 }]).map((c) => c.id).join() === '22,21,20');

// Копия с ежедневными расходами
const dBackupCats = [{ id: 1, section: 'car', name: 'Топливо', kind: 'fuel' }, ...dCats];
const dBackup = buildBackup(dBackupCats, [], new Date('2026-11-29T10:00:00Z'), { dailyExpenses: dExp.map((e) => ({ ...e })) });
const dCheck = validateBackup(JSON.parse(JSON.stringify(dBackup)), { requiredSection: 'car' });
check('копия: версия формата 3', dBackup.schemaVersion === 3);
check('копия с расходами: проходит проверку и считает их', dCheck.ok && dCheck.summary.dailyExpenses === 5);
check('копия формата 2 (без ежедневных расходов) всё ещё читается', validateBackup({ ...backup, schemaVersion: 2, dailyExpenses: undefined }, { requiredSection: 'car' }).ok);
check('копия: расход с неизвестной категорией -> ошибка', !validateBackup({ ...dBackup, dailyExpenses: [{ ...dExp[0], category_id: 99 }] }).ok);
check('копия: расход с плохой датой -> ошибка', !validateBackup({ ...dBackup, dailyExpenses: [{ ...dExp[0], date: '2026-02-30' }] }).ok);
check('копия: расход с нулевой суммой -> ошибка', !validateBackup({ ...dBackup, dailyExpenses: [{ ...dExp[0], amount: 0 }] }).ok);
check('копия: повтор id расхода -> ошибка', !validateBackup({ ...dBackup, dailyExpenses: [dExp[0], dExp[0]] }).ok);
check('копия: расходы не списком -> ошибка', !validateBackup({ ...dBackup, dailyExpenses: 'x' }).ok);

// ---------- Общие расходы (stats-general.js) ----------
const gToday = '2026-11-29';
const gCarCats = [{ id: 1, name: 'Топливо', kind: 'fuel' }, { id: 2, name: 'Ремонт', kind: 'regular' }];
const gDailyCats = [{ id: 20, name: 'Продукты' }, { id: 21, name: 'Транспорт' }];
const gTripCats = [{ id: 30, name: 'Жильё' }, { id: 21, name: 'Транспорт' }];
const gItems = buildGeneralItems({
  carRecords: [
    { id: 1, date: '2026-11-05', category_id: 1, amount: 300 },
    { id: 2, date: '2026-10-10', category_id: 2, amount: 100, amount_base: 200 },
  ],
  carCategories: gCarCats,
  dailyExpenses: [
    { id: 1, date: '2026-11-10', category_id: 20, amount: 100.5 },
    { id: 2, date: '2026-10-20', category_id: 21, amount: 50 },
    { id: 3, date: '2026-11-11', category_id: 99, amount: 1 },
  ],
  dailyCategories: gDailyCats,
  tripExpenses: [
    { id: 1, date: '2026-11-15', category_id: 30, amount: 100, currency: 'EUR', amount_base: 400 },
    { id: 2, date: '2026-09-01', category_id: 21, amount: 999, amount_base: 999 },
  ],
  tripCategories: gTripCats,
});
check('общие: собраны все три источника', gItems.length === 7 && ['car', 'daily', 'trips'].every((s) => gItems.some((i) => i.source === s)));
check('общие: поездки берутся в злотых (amount_base)', gItems.find((i) => i.source === 'trips' && i.date === '2026-11-15').amount === 400);
check('общие: у автомобиля amount_base важнее amount', gItems.find((i) => i.date === '2026-10-10').amount === 200);
check('общие: названия категорий подставлены, неизвестная подписана', gItems.find((i) => i.categoryName === 'Жильё') && gItems.find((i) => i.categoryId === 99).categoryName === 'Без категории');
check('общие: без данных — пустой список', buildGeneralItems({}).length === 0);

const gNov = summarizeGeneral(gItems, { from: '2026-11-01', to: '2026-11-30' });
check('общие: итоги по источникам за ноябрь', gNov.car === 300 && gNov.daily === 101.5 && gNov.trips === 400 && gNov.total === 801.5 && gNov.count === 4);
check('общие: границы периода входят', summarizeGeneral(gItems, { from: '2026-11-05', to: '2026-11-05' }).total === 300);
check('общие: вне периода не считается', summarizeGeneral(gItems, { from: '2026-12-01', to: '2026-12-31' }).count === 0);

const gCats = byGeneralCategory(gItems, { from: '2026-09-01', to: '2026-11-30' });
check('общие: категории от большей суммы к меньшей', gCats[0].name === 'Транспорт' && gCats[0].amount === 999 && gCats[0].source === 'trips' && gCats.map((c) => c.amount).join() === [...gCats.map((c) => c.amount)].sort((a, b) => b - a).join());
check('общие: «Транспорт» двух разделов — две разные строки', gCats.filter((c) => c.name === 'Транспорт').length === 2 && gCats.filter((c) => c.name === 'Транспорт').map((c) => c.sourceLabel).sort().join() === 'Ежедневные,Поездки');
check('общие: доли категорий дают 100', Math.abs(gCats.reduce((a, c) => a + c.share, 0) - 100) < 1e-6);
check('общие: по разделам — только непустые, от большего', bySource(gNov).map((s) => s.key).join() === 'trips,car,daily' && bySource(summarizeGeneral(gItems, { from: '2026-09-01', to: '2026-09-30' })).length === 1);

const genMonth = buildGeneralModel({ kind: 'month', items: gItems, today: gToday });
check('общие, месяц: итоги и сравнение с прошлым месяцем', genMonth.current.total === 801.5 && genMonth.previous.total === 250 && genMonth.previous.car === 200 && genMonth.compareTitle === 'Октябрь 2026');
check('общие, месяц: линия нарастающим итогом до сегодня', genMonth.chart.type === 'cumulative' && genMonth.chart.current.length === 29 && genMonth.chart.current.at(-1) === 801.5 && genMonth.chart.previous.length === 31 && genMonth.chart.previous.at(-1) === 250);
check('общие, месяц: стрелки', genMonth.monthNav.canPrev && !genMonth.monthNav.canNext && genMonth.monthNav.prevMonth === '2026-10');
check('общие, месяц: разделы и категории готовы', genMonth.sources.length === 3 && genMonth.categories.length === 4 && !genMonth.isEmpty);
const genOct = buildGeneralModel({ kind: 'month', items: gItems, today: gToday, month: '2026-10' });
check('общие, прошлый месяц целиком', genOct.current.total === 250 && genOct.previous.total === 999 && genOct.chart.current.length === 31 && genOct.monthNav.canNext);
const genYear = buildGeneralModel({ kind: 'year', items: gItems, today: gToday });
check('общие, год: столбики по месяцам до текущего', genYear.chart.type === 'bars' && genYear.grouping === 'month' && genYear.chart.labels.length === 11 && genYear.groups.length === 11);
check('общие, год: сумма столбиков равна итогу', Math.abs(['car', 'daily', 'trips'].reduce((a, k) => a + genYear.chart[k].reduce((x, y) => x + y, 0), 0) - genYear.current.total) < 1e-6 && genYear.current.total === 2050.5);
check('общие, год: сентябрь — только поездки', genYear.groups[8].trips === 999 && genYear.groups[8].car === 0 && genYear.groups[8].total === 999);
const genAll = buildGeneralModel({ kind: 'all', items: gItems, today: gToday });
check('общие, всё время: с первого расхода по месяцам', genAll.chart.labels.length === 3 && genAll.rangeText.startsWith('Всё время') && genAll.previous === null && genAll.monthNav === null);
const genLast = buildGeneralModel({ kind: 'lastYear', items: gItems, today: gToday });
check('общие, прошлый год: данных нет', genLast.isEmpty && genLast.current.total === 0 && genLast.sources.length === 0);
const genEmpty = buildGeneralModel({ kind: 'all', items: [], today: gToday });
check('общие: совсем нет данных', genEmpty.isEmpty && genEmpty.rangeText === 'Данных пока нет');

// ---------- Журнал автомобиля: тип категории для иконки ----------
const jrCats = [{ id: 1, name: 'Топливо', kind: 'fuel' }, { id: 2, name: 'Ремонт', kind: 'regular' }];
const jrRecs = [
  { id: 1, date: '2026-11-01', mileage: 1000, amount: 200, category_id: 1, liters: 30, comment: '' },
  { id: 2, date: '2026-11-05', mileage: 1100, amount: 90, category_id: 2, comment: 'масло' },
];
const jrModel = buildHistory({ records: jrRecs, categories: jrCats, selection: 'all' });
check('журнал: у каждой записи есть тип категории (для иконки)', jrModel.items[0].kind === 'regular' && jrModel.items[1].kind === 'fuel');
check('журнал: новые записи сверху', jrModel.items.map((i) => i.id).join() === '2,1');
check('журнал: запись без категории считается обычной', buildHistory({ records: [{ id: 3, date: '2026-11-06', mileage: 1, amount: 1, category_id: 99 }], categories: jrCats, selection: 'all' }).items[0].kind === 'regular');
check('журнал: фильтр «только топливо» по-прежнему работает', buildHistory({ records: jrRecs, categories: jrCats, selection: 'fuel' }).items.length === 1);

// ---------- Аналитика по одному разделу ----------
const oTrips = buildGeneralModel({ kind: 'month', items: gItems, today: gToday, only: 'trips' });
check('один раздел: только его сумма', oTrips.only === 'trips' && oTrips.current.total === 400 && oTrips.current.car === 0 && oTrips.current.count === 1);
check('один раздел: нет разбивки по разделам', oTrips.sources.length === 0 && buildGeneralModel({ kind: 'month', items: gItems, today: gToday }).sources.length === 3);
check('один раздел: категории только этого раздела', oTrips.categories.length === 1 && oTrips.categories[0].name === 'Жильё');
check('один раздел: сравнение с прошлым месяцем только по нему', oTrips.previous.total === 0);
const oDaily = buildGeneralModel({ kind: 'month', items: gItems, today: gToday, only: 'daily' });
check('один раздел: расходы за ноябрь (100,5 + 1)', oDaily.current.total === 101.5 && oDaily.current.count === 2 && oDaily.chart.current.at(-1) === 101.5);
check('в среднем за день: 101,5 за 29 дней', oDaily.current.days === 29 && oDaily.current.perDay === 3.5);
check('средний расход: 101,5 / 2', oDaily.current.average === 50.75);
check('сравнение: прошлый период — те же 29 дней (1,72 в день)', oDaily.previous.days === 29 && oDaily.previous.perDay === 1.72);
check('пустой период: среднего нет, делить на ноль нельзя', summarizeGeneral([], { from: '2026-11-01', to: '2026-11-29' }).average === 0 && summarizeGeneral([], { from: '2026-11-01', to: '2026-11-29' }).perDay === 0);
check('один день в периоде', summarizeGeneral(gItems, { from: '2026-11-05', to: '2026-11-05' }).days === 1);
const oYear = buildGeneralModel({ kind: 'year', items: gItems, today: gToday, only: 'trips' });
check('один раздел, год: столбики только его', oYear.chart.trips.reduce((a, b) => a + b, 0) === 1399 && oYear.chart.car.every((v) => v === 0) && oYear.chart.daily.every((v) => v === 0));
check('один раздел: пустой, если расходов нет', buildGeneralModel({ kind: 'month', items: gItems.filter((i) => i.source !== 'trips'), today: gToday, only: 'trips' }).isEmpty);

// ---------- Значки категорий расходов ----------
check('значки: все названия по умолчанию узнаются', DEFAULT_DAILY_CATEGORIES.every((c) => iconKeyFor(c.name) !== 'tag'));
check('значки: продукты — тележка, кафе — приборы, транспорт — автобус', iconKeyFor('Продукты') === 'cart' && iconKeyFor('Кафе и рестораны') === 'food' && iconKeyFor('Транспорт') === 'bus');
check('значки: связь и интернет, здоровье, дети', iconKeyFor('Связь и интернет') === 'wifi' && iconKeyFor('Здоровье') === 'health' && iconKeyFor('Дети') === 'kids');
check('значки: одежда, развлечения, подарки, прочее', iconKeyFor('Одежда') === 'clothes' && iconKeyFor('Развлечения и подписки') === 'game' && iconKeyFor('Подарки') === 'gift' && iconKeyFor('Прочее') === 'dots');
check('значки: регистр не важен', iconKeyFor('ПРОДУКТЫ') === 'cart' && iconKeyFor('дом') === 'home');
check('значки: ищется начало слова, а не любое вхождение', iconKeyFor('Автодом') === 'tag' && iconKeyFor('Домашние дела') === 'home');
check('значки: неизвестная категория получает общий значок', iconKeyFor('Питомцы') === 'tag' && iconKeyFor('') === 'tag' && iconKeyFor(undefined) === 'tag');

// ---------- Длина названий категорий расходов (плитки) ----------
const tileCats = [{ id: 1, section: 'daily', name: 'Продукты', kind: 'regular' }];
const tileName = (name, extra = {}) => validateCategory({ section: 'daily', name, kind: 'regular', ...extra }, tileCats);
check('плитки: короткое название проходит', tileName('Питомцы').ok);
check('плитки: «Развлечения и подписки» (22 символа) проходит', tileName('Развлечения и подписки').ok);
check('плитки: ровно 24 символа проходит, 25 — нет', tileName('а'.repeat(12) + ' ' + 'б'.repeat(11)).ok && !tileName('а'.repeat(12) + ' ' + 'б'.repeat(12)).ok);
check('плитки: сообщение про длину', tileName('а'.repeat(12) + ' ' + 'б'.repeat(12)).errors.name.includes('24'));
check('плитки: слово из 12 букв проходит', tileName('Развлечения').ok && tileName('а'.repeat(12)).ok);
check('плитки: слово из 13 букв не проходит и названо в ошибке', tileName('Электричество').errors.name.includes('Электричество') && tileName('Электричество').errors.name.includes('12'));
check('плитки: длинное слово внутри названия тоже ловится', !tileName('Платежи Электричество').ok);
check('плитки: пустое и повтор по-прежнему ловятся', tileName('   ').errors.name === 'Введите название' && tileName('продукты').errors.name === 'Такая категория уже есть');
check('автомобиль: длинные названия по-прежнему можно (до 40)', validateCategory({ section: 'car', name: 'Электричество и зарядные станции', kind: 'regular' }, []).ok && !validateCategory({ section: 'car', name: 'а'.repeat(41), kind: 'regular' }, []).ok);
check('самое длинное слово', longestWord('Кафе и рестораны') === 'рестораны' && longestWord('') === '' && longestWord(undefined) === '');
check('стандартные категории расходов подходят под правила плиток', DEFAULT_DAILY_CATEGORIES.every((c) => c.name.length <= TILE_NAME_MAX && longestWord(c.name).length <= TILE_WORD_MAX));

// ---------- Расходы одной категории за период ----------
const cdItems = buildGeneralItems({
  carRecords: [
    { id: 1, date: '2026-11-05', category_id: 1, amount: 300, mileage: 32115, liters: 30.15, comment: 'АЗС у дома' },
    { id: 2, date: '2026-11-20', category_id: 1, amount: 150, mileage: 32400 },
    { id: 3, date: '2026-10-30', category_id: 1, amount: 99, mileage: 32000 },
  ],
  carCategories: [{ id: 1, name: 'Топливо', kind: 'fuel' }],
  dailyExpenses: [
    { id: 1, date: '2026-11-10', category_id: 1, amount: 40, comment: 'хлеб' },
    { id: 2, date: '2026-11-10', category_id: 1, amount: 60, comment: '' },
    { id: 3, date: '2026-11-11', category_id: 2, amount: 7, comment: '' },
  ],
  dailyCategories: [{ id: 1, name: 'Продукты' }, { id: 2, name: 'Дом' }],
  tripExpenses: [{ id: 1, trip_id: 5, date: '2026-11-12', category_id: 1, amount: 100, currency: 'EUR', amount_base: 430, comment: 'ужин' }],
  tripCategories: [{ id: 1, name: 'Еда' }],
  trips: [{ id: 5, name: 'Берлин' }],
});
const cdRange = { from: '2026-11-01', to: '2026-11-30' };
check('категория: у каждого расхода есть ключ раздела и категории', cdItems.every((i) => i.key === `${i.source}:${i.categoryId}`));
const cdCar = categoryEntries(cdItems, 'car:1', cdRange);
check('категория: только этот раздел и период, новые сверху', cdCar.map((e) => e.id).join() === '2,1' && cdCar.every((e) => e.date >= '2026-11-01'));
check('категория: границы периода входят', categoryEntries(cdItems, 'car:1', { from: '2026-11-05', to: '2026-11-05' }).length === 1);
check('категория: с одним номером в разных разделах не смешиваются', categoryEntries(cdItems, 'daily:1', cdRange).length === 2 && categoryEntries(cdItems, 'trips:1', cdRange).length === 1);
check('категория: при одной дате позднее добавленные выше', categoryEntries(cdItems, 'daily:1', cdRange).map((e) => e.id).join() === '2,1');
check('категория: подпись автомобиля — комментарий, пробег, литры', cdCar[1].note.includes('АЗС у дома') && cdCar[1].note.includes('км') && cdCar[1].note.includes('30,15 л'));
check('категория: без комментария и литров только пробег', cdCar[0].note.endsWith('км') && !cdCar[0].note.includes(' л'));
check('категория: подпись расходов — комментарий', categoryEntries(cdItems, 'daily:1', cdRange).map((e) => e.note).join() === ',хлеб');
const cdTrip = categoryEntries(cdItems, 'trips:1', cdRange)[0];
check('категория: подпись поездки — название, комментарий и сумма в валюте', cdTrip.note.includes('Берлин') && cdTrip.note.includes('ужин') && cdTrip.note.includes('€') && cdTrip.amount === 430);
check('категория: нет расходов — пустой список', categoryEntries(cdItems, 'car:99', cdRange).length === 0);
const cdRecs = categoryRecords([
  { id: 1, date: '2026-11-05', category_id: 1, amount: 300, amount_base: 310, mileage: 32115, liters: 30.15, comment: 'АЗС' },
  { id: 2, date: '2026-11-20', category_id: 1, amount: 150, mileage: 32400 },
  { id: 3, date: '2026-11-21', category_id: 2, amount: 5, mileage: 32410 },
  { id: 4, date: '2026-10-01', category_id: 1, amount: 1, mileage: 1 },
], 1, cdRange);
check('автомобиль: записи категории за период, новые сверху', cdRecs.map((e) => e.id).join() === '2,1');
check('автомобиль: сумма в злотых (amount_base важнее), подпись с пробегом и литрами', cdRecs[1].amount === 310 && cdRecs[1].note.includes('АЗС') && cdRecs[1].note.includes('30,15 л'));
const rangeModel = buildGeneralModel({ kind: 'month', items: cdItems, today: '2026-11-29' });
check('модель: границы периода для списка категории', rangeModel.range.from === '2026-11-01' && rangeModel.range.to === '2026-11-29');
check('модель автомобиля: тоже отдаёт границы периода', buildStatsModel({ kind: 'month', records: [], categories: [], today: '2026-11-29' }).range.from === '2026-11-01');
check('категория: у расхода указан раздел и номер (чтобы открыть его на изменение)', cdCar.every((e) => e.source === 'car' && Number.isInteger(e.id)) && categoryEntries(cdItems, 'daily:1', cdRange).every((e) => e.source === 'daily') && cdTrip.source === 'trips');
check('автомобиль: у записи указан раздел', cdRecs.every((e) => e.source === 'car'));

// ---------- График одной категории ----------
const ccMonth = buildCategoryChart(cdItems, 'car:1', rangeModel);
check('график категории, месяц: линия нарастающим итогом', ccMonth.type === 'cumulative' && ccMonth.current.length === 29 && ccMonth.previous.length === 31);
check('график категории: этот месяц 300 + 150 = 450, прошлый 99', ccMonth.current.at(-1) === 450 && ccMonth.previous.at(-1) === 99);
check('график категории: растёт по дням (5-го уже 300, 4-го ещё 0, 20-го 450)', ccMonth.current[3] === 0 && ccMonth.current[4] === 300 && ccMonth.current[19] === 450);
check('график категории: подписи этого и прошлого месяца', ccMonth.currentLabel === 'Ноябрь 2026' && ccMonth.previousLabel === 'Октябрь 2026');
check('график категории: другая категория считается отдельно', buildCategoryChart(cdItems, 'daily:1', rangeModel).current.at(-1) === 100 && buildCategoryChart(cdItems, 'trips:1', rangeModel).current.at(-1) === 430);
check('график категории: пустая категория — нули', buildCategoryChart(cdItems, 'car:99', rangeModel).current.every((v) => v === 0));
const ccYear = buildCategoryChart(cdItems, 'car:1', buildGeneralModel({ kind: 'year', items: cdItems, today: '2026-11-29' }));
check('график категории, год: столбики по месяцам до текущего', ccYear.type === 'bars' && ccYear.unit === 'месяцам' && ccYear.labels.length === 11 && ccYear.values.length === 11);
check('график категории, год: октябрь 99, ноябрь 450, остальные нули', ccYear.values[9] === 99 && ccYear.values[10] === 450 && ccYear.values.slice(0, 9).every((v) => v === 0));
check('график категории, год: число расходов в месяце', ccYear.counts[10] === 2 && ccYear.counts[9] === 1 && ccYear.titles[10] === 'Ноябрь 2026');
const ccAll = buildCategoryChart(cdItems, 'daily:1', buildGeneralModel({ kind: 'all', items: cdItems, today: '2026-11-29' }));
check('график категории, всё время: столбики с первого расхода', ccAll.type === 'bars' && ccAll.labels.length === 2 && ccAll.values[1] === 100);
const ccCarModel = buildStatsModel({ kind: 'month', records: [{ id: 1, date: '2026-11-05', category_id: 1, amount: 300, mileage: 1000 }], categories: [{ id: 1, name: 'Топливо', kind: 'fuel' }], today: '2026-11-29' });
const ccCar = buildCategoryChart(buildGeneralItems({ carRecords: [{ id: 1, date: '2026-11-05', category_id: 1, amount: 300, mileage: 1000 }], carCategories: [{ id: 1, name: 'Топливо', kind: 'fuel' }] }), 'car:1', ccCarModel);
check('график категории: работает и с моделью автомобиля', ccCar.type === 'cumulative' && ccCar.current.at(-1) === 300 && ccCarModel.compareRange.from === '2026-10-01');

const failed = results.filter((r) => !r.ok);
console.log(`Тесты: ${results.length - failed.length} из ${results.length} пройдено`);
failed.forEach((r) => console.error('ПРОВАЛ:', r.name));

if (typeof document !== 'undefined') {
  const ul = document.getElementById('results');
  document.getElementById('summary').textContent =
    failed.length === 0 ? `Все тесты пройдены (${results.length})` : `Провалено: ${failed.length} из ${results.length}`;
  for (const r of results) {
    const li = document.createElement('li');
    li.textContent = `${r.ok ? '✔' : '✘'} ${r.name}`;
    li.style.color = r.ok ? '#1a7f37' : '#c62828';
    ul.append(li);
  }
}
