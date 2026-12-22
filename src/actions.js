/**
 * The functions behind the Rovo agent's actions. manifest.yml points at them, and
 * CONTRACTS.md ("Rovo agent") fixes their names, inputs and results.
 *
 * Forge calls an action as (payload, context):
 *  - payload holds the inputs, which an AI model wrote, so none of them can be trusted. On
 *    some screens it also has payload.context.jira, which says what the user is viewing.
 *  - context is filled in by Forge, and is the only place we take the user's identity from.
 *
 * These functions only read the inputs and reword the results. All scheduling and every
 * safety check is in src/backend/, the same code the board uses.
 */
import { applyPlan, findOwnPlan } from './backend/apply.js';
import { defaultDeps } from './backend/defaults.js';
import { AppError, respond } from './backend/errors.js';
import { getSchedule } from './backend/get-schedule.js';
import { createJira, withDeadline } from './backend/jira.js';
import { findProject } from './backend/project.js';
import { simulateDisruption } from './backend/simulate.js';
import { extraWeekDays } from './engine/extra-week.js';
import { ERRORS } from './shared/contracts.js';
import { formatDay, isValidDate } from './shared/dates.js';

const invalid = (message) => new AppError(ERRORS.INVALID_INPUT, message);

/**
 * Rovo retells whatever we return, so failures carry a sentence and no error code. respond()
 * still lets Forge's "Allow access" error through, and hides the details of unexpected ones.
 */
async function answer(run) {
  const result = await respond(run);
  return result.ok ? result : { ok: false, message: result.error.message };
}

/**
 * The action docs say the account ID is in the context, and the function reference puts it
 * under context.principal. Accept either. Never read it from the payload.
 */
function accountFrom(context) {
  const accountId = context?.accountId ?? context?.principal?.accountId;
  if (typeof accountId !== 'string' || !accountId) {
    throw new AppError(ERRORS.NO_PERMISSION, "Rain Plan couldn't tell who is asking. Start a new chat and try again.");
  }
  return accountId;
}

/** A text input without its outer spaces. A missing input is the same as an empty one. */
function readText(value, name) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw invalid(`${name} must be text.`);
  return value.trim();
}

/** The project named in the inputs, or else the one the user is viewing. */
async function actorFor(payload, context, deps) {
  const accountId = accountFrom(context);
  const viewing = payload?.context?.jira;
  const reference = readText(payload?.projectKey, 'projectKey') || viewing?.projectKey || viewing?.projectId;
  if (!reference) throw invalid('No project is open. Ask the user which Jira project (space) to use, and wait for the answer. Do not guess.');
  const project = await findProject(reference, createJira(deps));
  return { projectId: project.id, projectKey: project.key, accountId };
}

const splitList = (text) => text.split(',').map((entry) => entry.trim()).filter(Boolean);

/** "2026-12-31, 2027-01-01" becomes a list of dates. */
function parseRainDates(value) {
  return splitList(readText(value, 'rainDates')).map((date) => {
    if (!isValidDate(date)) {
      throw invalid('rainDates must be real dates written as YYYY-MM-DD, separated by commas. Example: 2026-12-31');
    }
    return date;
  });
}

/** "Maya:2026-12-30, Theo:2026-12-31" becomes a list of { name, date }. */
function parseCastOut(value) {
  return splitList(readText(value, 'castOut')).map((entry) => {
    const [name, date, ...rest] = entry.split(':').map((part) => part.trim());
    if (!name || !isValidDate(date) || rest.length > 0) {
      throw invalid(
        'castOut must be Name:YYYY-MM-DD entries with real dates, separated by commas, one per person per day. ' +
          'Example: Maya:2026-12-30',
      );
    }
    return { name, date };
  });
}

/** A yes or no input. A model may send it as text. Anything unclear counts as no. */
const parseYes = (value) => value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');

/**
 * Lets "maya" mean "Maya". An exact name always wins. A name that fits two people is refused
 * rather than guessed, and one that fits nobody is left for the backend to refuse.
 */
function spellAsInShoot(castOut, cast) {
  const plain = (name) => name.replace(/\s+/g, '').toLowerCase();
  return castOut.map(({ name, date }) => {
    if (cast.includes(name)) return { name, date };
    const matches = cast.filter((member) => plain(member) === plain(name));
    if (matches.length > 1) {
      throw invalid(`"${name}" could mean ${matches.join(' or ')}. Ask the user which one, and spell it exactly.`);
    }
    return { name: matches[0] ?? name, date };
  });
}

const castOf = (schedule) => [...new Set(schedule.scenes.flatMap((scene) => scene.cast))].sort();

/** A date in both forms: exact for the next action, and readable for the user. */
const dated = (date) => ({ date, day: formatDay(date) });

/** How a scene is named to the user. */
const label = (scene) => ({ sceneNumber: scene.sceneNumber, title: scene.title, issueKey: scene.key });

function describeSchedule(projectKey, schedule) {
  return {
    projectKey,
    ...(schedule.scenes.length === 0 && { message: 'This project has no scenes yet. Fill in Scene details on a ticket, or load the sample shoot on the Rain Plan page.' }),
    cast: castOf(schedule),
    shootDays: schedule.days.map((date) => ({
      ...dated(date),
      scenes: schedule.scenes
        .filter((scene) => scene.shootDate === date)
        .map((scene) => ({
          ...label(scene),
          type: `${scene.setting} ${scene.time}`,
          location: scene.location,
          cast: scene.cast,
          minutes: scene.minutes,
        })),
    })),
    // Only for working out dates. These are not shoot days.
    extraWeekWouldAdd: extraWeekDays(schedule).map(dated),
    alreadyUnavailable: schedule.castUnavailable.map(({ name, date }) => ({ name, ...dated(date) })),
  };
}

/**
 * What applying a plan will change, in one line. Before an UPDATE action runs, Rovo shows its inputs to the user and
 * asks them to confirm. A plan ID alone means nothing to a person, so this line is an input
 * too. The AI model copies it, and matchesPlan() checks the copy.
 */
function summarize(moves, schedule) {
  const scenes = new Map(schedule.scenes.map((scene) => [scene.id, scene]));
  const lines = moves.map(({ id, fromDate, toDate }) => {
    const { sceneNumber, title } = scenes.get(id);
    return `Scene ${sceneNumber} (${title}): ${formatDay(fromDate)} to ${formatDay(toDate)}`;
  });
  const newDays = [...new Set(moves.map((move) => move.toDate))].filter((day) => !schedule.days.includes(day)).sort();
  if (newDays.length > 0) lines.push(`New shoot days: ${newDays.map(formatDay).join(', ')}`);
  return lines.join('; ');
}

/** Compares letters and digits only, since a model may change quotes, spaces or dashes. */
function matchesPlan(changes, expected) {
  const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  return plain(changes) === plain(expected);
}

/** @param schedule the one the plan was made from, which names the scenes in the plan */
function describePlan(projectKey, plan, schedule) {
  const scenes = new Map(schedule.scenes.map((scene) => [scene.id, scene]));
  const moves = plan.moves.map((move) => ({
    ...label(scenes.get(move.id)),
    from: dated(move.fromDate),
    to: dated(move.toDate),
    reason: move.reasonText,
  }));
  const unscheduled = plan.unscheduled.map((entry) => ({
    ...label(scenes.get(entry.id)),
    keeps: dated(entry.fromDate),
    reason: entry.reasonText,
  }));

  return {
    projectKey,
    // A plan with no moves has nothing to apply, so it is given no ID.
    ...(moves.length > 0 && { planId: plan.planId, changes: summarize(plan.moves, schedule) }),
    status:
      moves.length > 0
        ? 'Nothing has been saved to Jira yet. Show this plan and ask the user whether to apply it.'
        : 'No scene can or needs to be moved, so there is nothing to apply. Nothing in Jira changed.',
    planQuality: plan.optimal
      ? 'This is the best possible plan under the scheduling rules.'
      : 'This is the best plan found. A better one may exist.',
    disruption: {
      rain: plan.disruption.rainDates.map(dated),
      castOut: plan.disruption.castOut.map(({ name, date }) => ({ name, ...dated(date) })),
    },
    moves,
    ...(plan.addedDays.length > 0 && {
      newShootDays: plan.addedDays.map(dated),
      newShootDaysNote:
        'These days are added to the shoot if the plan is applied. Rain Plan does not know who is available on them, ' +
        'so tell the user to check with the cast.',
    }),
    ...(plan.extraWeek && plan.addedDays.length === 0 && {
      extraWeekNote: unscheduled.length > 0 ? 'An extra week does not help.' : 'The extra week is not needed, so no days are added.',
    }),
    unscheduled,
    ...(unscheduled.length > 0 && {
      unscheduledNote:
        'These scenes fit on no shoot day. They keep their old date in Jira and still need a decision.' +
        (plan.extraWeek ? '' : ' Ask the user whether to add an extra week to the shoot. If they agree, plan again with extraWeek true.'),
    }),
  };
}

function describeApplied({ schedule, updated, failed }) {
  const byKey = new Map(schedule.scenes.map((scene) => [scene.key, scene]));
  const list = (keys) => keys.map((key) => byKey.get(key)).map((scene) => ({ ...label(scene), ...dated(scene.shootDate) }));
  let message =
    'Every scene that the plan moves is now on its new shoot date in Jira. Any unscheduled scenes keep their ' +
    'old date and still need a decision.';
  if (failed.length > 0) {
    message =
      `Only part of the plan was applied: ${updated.length} scene(s) are on their new date and ${failed.length} are not. ` +
      'Tell the user both lists. To retry, ask the user first, then apply the same plan ID and changes again.';
  } else if (updated.length === 0) {
    message = 'This plan moves no scenes, so nothing changed.';
  }
  return { message, updated: list(updated), notUpdated: list(failed) };
}

/**
 * Each action makes several backend calls. They must share one time budget, because Forge
 * limits the action as a whole. So every action starts with withDeadline().
 *
 * @param deps the outside world, so that tests can pass fakes. See backend/defaults.js.
 */
export function createActions(deps = defaultDeps) {
  return {
    getScheduleAction: (payload, context) =>
      answer(async () => {
        const shared = withDeadline(deps);
        const actor = await actorFor(payload, context, shared);
        const { schedule } = await getSchedule(actor, undefined, shared);
        return describeSchedule(actor.projectKey, schedule);
      }),

    simulateDisruptionAction: (payload, context) =>
      answer(async () => {
        // Read the inputs first: there is no point calling Jira for text that does not parse.
        const rainDates = parseRainDates(payload?.rainDates);
        const castOut = parseCastOut(payload?.castOut);
        const extraWeek = parseYes(payload?.extraWeek);
        if (rainDates.length === 0 && castOut.length === 0) {
          throw invalid('Give at least one disruption: rainDates, castOut or both. Ask the user if it is unclear.');
        }

        const shared = withDeadline(deps);
        const actor = await actorFor(payload, context, shared);
        const { schedule } = await getSchedule(actor, undefined, shared);
        const cast = castOf(schedule);
        const input = { rainDates, castOut: spellAsInShoot(castOut, cast), extraWeek };
        let plan;
        try {
          ({ plan } = await simulateDisruption(actor, input, shared));
        } catch (error) {
          // Tell the agent what would have been accepted, so that it can correct itself.
          if (error.code !== ERRORS.INVALID_INPUT || cast.length === 0) throw error;
          const days = extraWeek ? [...schedule.days, ...extraWeekDays(schedule)] : schedule.days;
          throw invalid(
            `${error.message} The ${extraWeek ? 'days, with the extra week,' : 'shoot days'} are ` +
              `${days.map((d) => `${formatDay(d)} (${d})`).join(', ')}. ` +
              `The cast is ${cast.join(', ')}.`,
          );
        }
        // The saved plan holds the exact schedule it was made from.
        const { baseSchedule } = await findOwnPlan(actor.accountId, plan.planId, deps);
        return describePlan(actor.projectKey, plan, baseSchedule);
      }),

    applyPlanAction: (payload, context) =>
      answer(async () => {
        const accountId = accountFrom(context);
        const planId = readText(payload?.planId, 'planId');
        // The project comes from the saved plan, never from the chat.
        const { projectId, moves, baseSchedule } = await findOwnPlan(accountId, planId, deps);
        // The user confirmed the text, not the ID, so the text has to describe this plan.
        const expected = summarize(moves, baseSchedule);
        if (!matchesPlan(readText(payload?.changes, 'changes'), expected)) {
          throw invalid(
            'Nothing was changed, because the summary shown to the user did not match the plan. Show the user this ' +
              `summary and ask again. Then copy it exactly into changes: ${expected}`,
          );
        }
        return describeApplied(await applyPlan({ projectId, accountId }, { planId }, withDeadline(deps)));
      }),
  };
}

// One export per name: "forge lint" cannot see exports made by destructuring.
const actions = createActions();
export const getScheduleAction = actions.getScheduleAction;
export const simulateDisruptionAction = actions.simulateDisruptionAction;
export const applyPlanAction = actions.applyPlanAction;
