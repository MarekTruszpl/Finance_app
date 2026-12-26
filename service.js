// service.js — следующий сервис: по пробегу из настроек. Без экрана.
// interval — км между сервисами, last — пробег на последнем сервисе
// Из файла копии берём только целые положительные числа. null — в копии настроек нет (старая копия)
export function serviceFromBackup(value) {
  if (!value || typeof value !== 'object') return null;
  const clean = (v) => (Number.isInteger(v) && v > 0 ? v : null);
  const result = { interval: clean(value.interval), last: clean(value.last) };
  return result.interval === null && result.last === null ? null : result;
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
