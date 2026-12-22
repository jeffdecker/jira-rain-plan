/**
 * Date helpers for YYYY-MM-DD text.
 *
 * Every calculation uses UTC. Local time could show or save a shoot day as the day
 * before or after, depending on where the code runs.
 *
 * Keep this file free of Forge and Node imports: the board bundles it for the browser.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** True only for real calendar dates written as YYYY-MM-DD, so 2026-02-30 is false. */
export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** addDays('2026-12-31', 1) is '2027-01-01'. */
export function addDays(date, count) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
}

/** The Monday after the given date. If the date is a Monday, this is a week later. */
export function nextMonday(date) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 is Sunday
  return addDays(date, (8 - weekday) % 7 || 7);
}

/** The Monday of the week that a date is in. Weeks run from Monday to Sunday. */
export const mondayOf = (date) => addDays(nextMonday(date), -7);

/** The next weekdays after a date. nextWeekdays('2027-01-01', 2) is Mon Jan 4 and Tue Jan 5. */
export function nextWeekdays(date, count) {
  const found = [];
  for (let day = addDays(date, 1); found.length < count; day = addDays(day, 1)) {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) found.push(day);
  }
  return found;
}

/** formatDay('2026-12-31') is 'Thu Dec 31'. Use it for every date a user reads. */
export function formatDay(date) {
  const day = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[day.getUTCDay()]} ${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()}`;
}
