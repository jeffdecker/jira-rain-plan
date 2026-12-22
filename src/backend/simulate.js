/**
 * Works out a new plan for a disruption and saves it. Nothing in Jira changes here.
 */
import { ERRORS, storageKeys } from '../shared/contracts.js';
import { extraWeekDays, planWithExtraWeek } from '../engine/extra-week.js';
import { isValidDate } from '../shared/dates.js';
import { fingerprintSchedule } from '../shared/fingerprint.js';
import { defaultDeps } from './defaults.js';
import { AppError } from './errors.js';
import { createJira } from './jira.js';
import { readCompleteShoot } from './shoot.js';

// Generous for a shoot, and small enough that bad input cannot make the planner struggle.
const MAX_RAIN_DATES = 31;
const MAX_CAST_OUT = 100;

const invalid = (message) => new AppError(ERRORS.INVALID_INPUT, message);

function readList(value, max, label) {
  const list = value ?? [];
  if (!Array.isArray(list)) throw invalid(`${label} must be a list.`);
  if (list.length > max) throw invalid(`Choose at most ${max} ${label.toLowerCase()}.`);
  return list;
}

/** Checks the input against the current schedule and returns a clean, sorted Disruption. */
function readDisruption(input, schedule, extraWeek) {
  // Someone can also be away in the extra week.
  const days = new Set([...schedule.days, ...(extraWeek ? extraWeekDays(schedule) : [])]);
  const cast = new Set(schedule.scenes.flatMap((scene) => scene.cast));
  const checkDay = (date) => {
    if (!isValidDate(date)) throw invalid('Dates must be real dates, written as YYYY-MM-DD.');
    if (!days.has(date)) throw invalid(`${date} is not one of the shoot days.`);
    return date;
  };

  const rainDates = readList(input?.rainDates, MAX_RAIN_DATES, 'Rain dates').map(checkDay);

  // A Map keyed by name and date drops repeated entries.
  const castOut = new Map();
  for (const entry of readList(input?.castOut, MAX_CAST_OUT, 'Cast absences')) {
    if (!cast.has(entry?.name)) throw invalid('A cast member in the request is not in this shoot.');
    const date = checkDay(entry.date);
    castOut.set(JSON.stringify([date, entry.name]), { name: entry.name, date });
  }

  return {
    rainDates: [...new Set(rainDates)].sort(),
    castOut: [...castOut.keys()].sort().map((key) => castOut.get(key)),
  };
}

/**
 * @param {{projectId: string, projectKey: string, accountId: string}} actor
 * @param {{rainDates?: string[], castOut?: {name: string, date: string}[], extraWeek?: boolean}} input
 */
export async function simulateDisruption(actor, input, deps = defaultDeps) {
  const { schedule } = await readCompleteShoot(actor.projectId, createJira(deps), deps);
  if (schedule.scenes.length === 0) {
    throw invalid('There are no scenes to reschedule yet. Fill in Scene details on a ticket, or load the sample shoot first.');
  }
  const extraWeek = input?.extraWeek === true;
  const disruption = readDisruption(input, schedule, extraWeek);

  // The engine gets copies, so what is saved below is exactly what was read from Jira.
  const copies = [structuredClone(schedule), structuredClone(disruption)];
  const result = extraWeek ? planWithExtraWeek(deps.engine, ...copies) : { ...deps.engine(...copies), addedDays: [] };

  const planId = deps.newId();
  await deps.kvs.set(
    storageKeys.plan(planId),
    {
      projectId: actor.projectId,
      accountId: actor.accountId,
      createdAt: deps.now(),
      baseSchedule: schedule,
      fingerprint: fingerprintSchedule(schedule),
      moves: result.moves.map(({ id, fromDate, toDate, reasonText }) => ({ id, fromDate, toDate, reasonText })),
    },
    { ttl: { unit: 'DAYS', value: 1 } },
  );

  return { plan: { ...result, planId, disruption, extraWeek } };
}
