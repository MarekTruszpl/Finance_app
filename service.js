// service.js — следующий сервис: по пробегу из настроек. Без экрана.
// interval — км между сервисами, last — пробег на последнем сервисе
// Из файла копии берём только целые положительные числа. null — в копии настроек нет (старая копия)
export function serviceFromBackup(value) {
  if (!value || typeof value !== 'object') return null;
  const clean = (v) => (Number.isInteger(v) && v > 0 ? v : null);
  const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const result = { interval: clean(value.interval), last: clean(value.last), insurance: date(value.insurance), inspection: date(value.inspection) };
  return Object.values(result).every((v) => v === null) ? null : result;
}

// Сроки документов. soon — до конца осталось не больше месяца (30 дней)
export function deadlines({ insurance, inspection }, today) {
  return [['Страховка', insurance], ['ТО', inspection]]
    .filter(([, date]) => date)
    .map(([name, date]) => {
      const days = Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
      return { name, date, days, expired: days < 0, soon: days >= 0 && days <= 30 };
    });
}

// Файл .ics. Каждое напоминание — отдельное событие на весь день (за 30 дней, за 7 и в сам срок)
// с сигналом в 9:00: так оно не зависит от того, перенесёт ли календарь несколько оповещений одного события.
// Прошедшие дни пропускаем. null — добавлять нечего.
export function buildCalendar(settings, today) {
  const stamp = `${today.replace(/-/g, '')}T000000Z`;
  const day = (iso, shift) => new Date(Date.parse(iso) + shift * 86400000).toISOString().slice(0, 10);
  const compact = (iso) => iso.replace(/-/g, '');
  const events = [['insurance', 'страховка авто'], ['inspection', 'ТО авто']]
    .filter(([key]) => settings[key])
    .flatMap(([key, name]) => [30, 7, 0].flatMap((before) => {
      const date = day(settings[key], -before);
      if (date < today) return [];
      const until = settings[key].split('-').reverse().join('.');
      const title = before ? `Через ${before} дней: ${name} (до ${until})` : `Сегодня последний день: ${name}`;
      return [
        'BEGIN:VEVENT',
        `UID:${key}-${before}-${settings[key]}@finance-app`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${compact(date)}`,
        `DTEND;VALUE=DATE:${compact(day(date, 1))}`,
        `SUMMARY:${title}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:PT9H', 'END:VALARM',
        'END:VEVENT',
      ];
    }));
  if (events.length === 0) return null;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//finance-app//RU', ...events, 'END:VCALENDAR', ''].join('\r\n');
}

export function nextService({ interval, last }, records, today) {
  if (!interval || last == null || records.length === 0) return null;
  const current = Math.max(...records.map((r) => r.mileage));
  const next = last + interval;
  const left = next - current;
  // Примерная дата: по среднему пробегу в день за последние 90 дней
  const since = new Date(Date.parse(today) - 90 * 86400000).toISOString().slice(0, 10);
  const recent = records.filter((r) => r.date >= since).sort((a, b) => a.mileage - b.mileage);
  const days = recent.length > 1 ? (Date.parse(today) - Date.parse(recent[0].date)) / 86400000 : 0;
  const perDay = days >= 14 ? (current - recent[0].mileage) / days : 0;
  const date = left > 0 && perDay > 0
    ? new Date(Date.parse(today) + Math.round(left / perDay) * 86400000).toISOString().slice(0, 10)
    : null;
  return { next, left, date };
}
