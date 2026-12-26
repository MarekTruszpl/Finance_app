// trip-fuel.js — топливо в поездках. Чистые функции: без экрана и без базы.
// Заправка хранится один раз, в записях автомобиля. Поле trip_id связывает её с поездкой.

export const isTripFuel = (record) => record.trip_id != null;

// Деньги машины: без заправок из поездок (они считаются расходами путешествия)
export const carMoneyRecords = (records) => records.filter((r) => !isTripFuel(r));

// Заправки из поездок в виде расходов поездки (только для показа и итогов, в базу не пишутся)
export function tripFuelExpenses(records, tripId = null) {
  return records
    .filter((r) => isTripFuel(r) && (tripId === null || r.trip_id === tripId))
    .map((r) => ({
      id: `car-${r.id}`,
      car_record_id: r.id,
      trip_id: r.trip_id,
      date: r.date,
      amount: r.amount,
      currency: r.currency ?? 'PLN',
      rate: r.rate ?? 1,
      amount_base: r.amount_base ?? r.amount,
      comment: r.comment ?? '',
    }));
}

// При удалении поездки заправки остаются в машине, пропадает только связь
export const unlinkTrip = (records, tripId) => records.map((r) => {
  if (r.trip_id !== tripId) return r;
  const { trip_id, ...rest } = r;
  return rest;
});
