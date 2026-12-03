const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Return UTC day boundaries (00:00:00.000Z to 23:59:59.999Z) and YYYY-MM-DD key.
 * @param {Date|string} [dateInput]
 * @returns {{ start: Date, end: Date, dateKey: string }}
 */
const getUTCDayBounds = (dateInput = new Date()) => {
  const date = dateInput instanceof Date ? new Date(dateInput.getTime()) : new Date(dateInput);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();

  const start = new Date(Date.UTC(year, month, day, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, day, 23, 59, 59, 999));
  const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return { start, end, dateKey };
};

/**
 * Return a new Date shifted by the given number of UTC days.
 * @param {Date|string} dateInput
 * @param {number} days
 * @returns {Date}
 */
const addUTCDays = (dateInput, days) => {
  const date = dateInput instanceof Date ? new Date(dateInput.getTime()) : new Date(dateInput);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
};

/**
 * Whole UTC calendar day difference: (toDayStart - fromDayStart) / MS_PER_DAY.
 * @param {Date|string} fromDate
 * @param {Date|string} toDate
 * @returns {number}
 */
const diffUTCDays = (fromDate, toDate) => {
  const fromStart = getUTCDayBounds(fromDate).start.getTime();
  const toStart = getUTCDayBounds(toDate).start.getTime();
  return Math.round((toStart - fromStart) / MS_PER_DAY);
};

module.exports = {
  MS_PER_DAY,
  getUTCDayBounds,
  addUTCDays,
  diffUTCDays,
};
