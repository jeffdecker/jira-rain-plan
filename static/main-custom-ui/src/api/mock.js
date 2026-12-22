/**
 * A pretend backend for "npm run dev" only. It is never part of the built app.
 *
 * It has canned plans, not a scheduling engine. Use these on the sample week:
 *   - rain on Thursday
 *   - Maya out on Wednesday
 *   - both of the above
 *   - rain on Thursday and Friday (two moves and two unscheduled, not a real engine answer)
 * Any other disruption that blocks something returns those scenes as unscheduled, which is
 * also how to see the unscheduled state (for example, mark Maya out on all five days).
 *
 * With the extra week, up to four of those scenes go on each new day.
 *
 * Add ?mock=<name> to the address to see other states (combine with commas):
 *   empty, slow, loadError, loadReject, simError, simReject, notOptimal,
 *   partial (Approve partly fails, Retry works), changed (SCHEDULE_CHANGED),
 *   applyReject, expired, retryExpired (with partial: the Retry finds the plan expired),
 *   missing (one scene cannot be read),
 *   overbooked (Monday starts over the daily limit)
 */
import { ERRORS, REASONS, RESOLVERS } from '../../../../src/shared/contracts.js';
import { extraWeekDays } from '../../../../src/engine/extra-week.js';
import { addDays, formatDay, nextMonday } from '../../../../src/shared/dates.js';
import { buildSampleShoot } from '../../../../src/shared/sample-shoot.js';

const flags = new Set((new URLSearchParams(window.location.search).get('mock') ?? '').split(','));
const monday = nextMonday(new Date().toISOString().slice(0, 10));
const day = (offset) => addDays(monday, offset);

let schedule = flags.has('empty') ? { days: [], scenes: [], castUnavailable: [] } : buildSampleShoot(monday);
if (flags.has('overbooked')) {
  for (const scene of schedule.scenes) if (scene.sceneNumber === 4 || scene.sceneNumber === 5) scene.shootDate = day(0);
}
const plans = new Map();
let partialDone = false;

const fail = (code, message) => ({ ok: false, error: { code, message } });
const copy = (value) => JSON.parse(JSON.stringify(value));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function mockInvoke(name, payload) {
  await wait(flags.has('slow') ? 4000 : 350);

  if (name === RESOLVERS.getSchedule) {
    if (flags.has('loadReject')) throw new Error('mock timeout');
    if (flags.has('loadError')) return fail(ERRORS.NO_PERMISSION, 'You do not have permission to see the issues in this project.');
    return { ok: true, schedule: copy(schedule), missing: flags.has('missing') ? 1 : 0 };
  }

  if (name === RESOLVERS.saveScene) {
    const { scene, before } = payload;
    const number = Math.max(0, ...schedule.scenes.map((s) => s.sceneNumber)) + 1;
    const saved = before ? { ...before, ...scene } : { ...scene, id: `new-${number}`, key: `MOCK-${number}`, sceneNumber: number, own: true };
    schedule.scenes = [...schedule.scenes.filter((s) => s.id !== saved.id), saved];
    schedule.days = [...new Set([...schedule.days, saved.shootDate])].sort();
    return { ok: true, schedule: copy(schedule), key: saved.key };
  }

  if (name === RESOLVERS.loadSampleShoot) {
    const created = schedule.scenes.length ? 0 : 14;
    schedule = buildSampleShoot(monday);
    return { ok: true, schedule: copy(schedule), created };
  }

  if (name === RESOLVERS.simulateDisruption) {
    if (flags.has('simReject')) throw new Error('mock timeout');
    if (flags.has('simError')) return fail(ERRORS.JIRA_ERROR, 'Jira could not be read just now. Try again in a moment.');
    const planId = `mock-${plans.size + 1}`;
    const plan = { planId, disruption: copy(payload), extraWeek: payload.extraWeek === true, optimal: !flags.has('notOptimal'), ...buildPlan(payload) };
    plans.set(planId, plan);
    return { ok: true, plan: copy(plan) };
  }

  if (name === RESOLVERS.applyPlan) {
    if (flags.has('applyReject')) throw new Error('mock timeout');
    if (flags.has('changed')) return fail(ERRORS.SCHEDULE_CHANGED, 'The schedule changed after this plan was made, so nothing was updated.');
    const plan = plans.get(payload.planId);
    if (!plan || flags.has('expired') || (flags.has('retryExpired') && partialDone)) return fail(ERRORS.PLAN_NOT_FOUND, 'This plan has expired.');

    const holdBack = flags.has('partial') && !partialDone ? plan.moves.slice(-1) : [];
    partialDone = true;
    const updated = [];
    for (const move of plan.moves) {
      if (holdBack.includes(move)) continue;
      const scene = schedule.scenes.find((s) => s.id === move.id);
      scene.shootDate = move.toDate;
      updated.push(scene.key);
      schedule.days = [...new Set([...schedule.days, move.toDate])].sort();
    }
    const failed = holdBack.map((move) => schedule.scenes.find((s) => s.id === move.id).key);
    return { ok: true, schedule: copy(schedule), updated, failed };
  }

  return fail(ERRORS.INVALID_INPUT, `The mock has no resolver called ${name}.`);
}

/** Which scenes can no longer shoot on their day, and why. */
function findBlocked({ rainDates, castOut }) {
  return schedule.scenes.flatMap((scene) => {
    const date = scene.shootDate;
    const reasons = [];
    if (scene.setting === 'EXT' && rainDates.includes(date)) reasons.push({ code: REASONS.RAIN, date });
    for (const out of castOut) {
      if (out.date === date && scene.cast.includes(out.name)) reasons.push({ code: REASONS.CAST_OUT, date, name: out.name });
    }
    return reasons.length ? [{ id: scene.id, sceneNumber: scene.sceneNumber, reasons }] : [];
  });
}

function buildPlan(disruption) {
  const blocked = findBlocked(disruption);

  // Canned destinations (scene number -> day of the week, 0 is Monday).
  const key = [...disruption.rainDates.map((d) => `rain:${d}`), ...disruption.castOut.map((c) => `${c.name}:${c.date}`)]
    .sort()
    .join('|');
  const canned =
    {
      [`rain:${day(3)}`]: { 10: 0, 11: 1 },
      [`rain:${day(3)}|rain:${day(4)}`]: { 10: 0, 11: 1 },
      [`Maya:${day(2)}`]: { 7: 0, 8: 1 },
      [[`rain:${day(3)}`, `Maya:${day(2)}`].sort().join('|')]: { 7: 3, 8: 3, 10: 0, 11: 1 },
    }[key] ?? {};

  const moves = [];
  const unscheduled = [];
  for (const item of blocked) {
    const scene = schedule.scenes.find((s) => s.id === item.id);
    const why = item.reasons
      .map((r) =>
        r.code === REASONS.RAIN
          ? `Rain on ${formatDay(r.date)}, and this is an exterior scene.`
          : `${r.name} is out on ${formatDay(r.date)}.`,
      )
      .join(' ');
    const to = canned[item.sceneNumber];
    if (to !== undefined && day(to) !== scene.shootDate) {
      moves.push({ ...item, fromDate: scene.shootDate, toDate: day(to), reasonText: why });
    } else {
      unscheduled.push({ ...item, fromDate: scene.shootDate, reasonText: `${why} No other shoot day works for this scene.` });
    }
  }
  if (!disruption.extraWeek) return { blocked, moves, unscheduled, addedDays: [] };

  const placed = unscheduled.map((item, i) => ({ ...item, toDate: extraWeekDays(schedule)[Math.floor(i / 4)] }));
  return { blocked, moves: [...moves, ...placed], unscheduled: [], addedDays: [...new Set(placed.map((m) => m.toDate))] };
}
