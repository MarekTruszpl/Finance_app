// Начальные категории раздела "car".
// kind: 'fuel'    -> в форме будут литры
//       'regular' -> в форме будет комментарий
// Позже категории можно будет менять в настройках: они хранятся в базе, а не в коде.
export const DEFAULT_CATEGORIES = [
  { section: 'car', name: 'Топливо',                 kind: 'fuel' },
  { section: 'car', name: 'ТО (масло, фильтры)',     kind: 'regular' },
  { section: 'car', name: 'Ремонт',                  kind: 'regular' },
  { section: 'car', name: 'Шины и диски',            kind: 'regular' },
  { section: 'car', name: 'Мойка и уход',            kind: 'regular' },
  { section: 'car', name: 'Страховка',               kind: 'regular' },
  { section: 'car', name: 'Налоги и штрафы',         kind: 'regular' },
  { section: 'car', name: 'Парковка и платные дороги', kind: 'regular' },
  { section: 'car', name: 'Прочее',                  kind: 'regular' },
];

// Начальные категории раздела "travel" (расходы поездок). Все обычные: литров и пробега у поездок нет.
export const DEFAULT_TRAVEL_CATEGORIES = [
  { section: 'travel', name: 'Жильё',        kind: 'regular' },
  { section: 'travel', name: 'Транспорт',    kind: 'regular' },
  { section: 'travel', name: 'Еда',          kind: 'regular' },
  { section: 'travel', name: 'Развлечения',  kind: 'regular' },
  { section: 'travel', name: 'Покупки',      kind: 'regular' },
  { section: 'travel', name: 'Прочее',       kind: 'regular' },
];

// Начальные категории раздела "daily" (ежедневные расходы). Общие, без мелочей. Топливо и сервис машины сюда
// не входят (они в разделе «Автомобиль»), иначе расход посчитается дважды.
export const DEFAULT_DAILY_CATEGORIES = [
  { section: 'daily', name: 'Продукты',               kind: 'regular' },
  { section: 'daily', name: 'Кафе и рестораны',       kind: 'regular' },
  { section: 'daily', name: 'Транспорт',              kind: 'regular' },
  { section: 'daily', name: 'Дом',                    kind: 'regular' },
  { section: 'daily', name: 'Связь и интернет',       kind: 'regular' },
  { section: 'daily', name: 'Здоровье',               kind: 'regular' },
  { section: 'daily', name: 'Дети',                   kind: 'regular' },
  { section: 'daily', name: 'Одежда',                 kind: 'regular' },
  { section: 'daily', name: 'Развлечения и подписки', kind: 'regular' },
  { section: 'daily', name: 'Подарки',                kind: 'regular' },
  { section: 'daily', name: 'Прочее',                 kind: 'regular' },
];

// Валюта, в которой приложение показывает итоги (код ISO 4217).
export const BASE_CURRENCY = 'PLN';

// Настройки разделов. multiCurrency: true включает выбор валюты и ввод курса.
// Для автомобиля всё в базовой валюте, мультивалютность пригодится в разделе путешествий.
export const SECTIONS = {
  car:    { name: 'Автомобиль',   multiCurrency: false },
  travel: { name: 'Путешествия',  multiCurrency: true },
  daily:  { name: 'Расходы',      multiCurrency: false }, // только злотые
};

// Валюты, доступные при вводе. Чтобы добавить свою, допишите строку по образцу.
// Первой стоит базовая валюта.
export const CURRENCIES = [
  { code: 'PLN', symbol: 'zł',  name: 'Злотый' },
  { code: 'EUR', symbol: '€',   name: 'Евро' },
  { code: 'USD', symbol: '$',   name: 'Доллар США' },
  { code: 'GBP', symbol: '£',   name: 'Фунт стерлингов' },
  { code: 'CHF', symbol: 'CHF', name: 'Швейцарский франк' },
  { code: 'CZK', symbol: 'Kč',  name: 'Чешская крона' },
  { code: 'UAH', symbol: '₴',   name: 'Гривна' },
  { code: 'TRY', symbol: '₺',   name: 'Турецкая лира' },
];

// Версия формата данных в резервной копии. Увеличиваем, когда меняется структура записей:
// тогда приложение сможет прочитать и преобразовать старые копии.
// 1 — записи и категории; 2 — добавились поездки (trips) и их расходы (tripExpenses);
// 3 — добавились ежедневные расходы (dailyExpenses).
export const SCHEMA_VERSION = 3;
