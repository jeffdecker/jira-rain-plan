/**
 * The board's state and actions, kept apart from the screens that draw them.
 *
 * The important rule: a plan is only ever shown (and approved) if it was made for exactly
 * the disruption that is switched on now.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ERRORS } from '../../../src/shared/contracts.js';
import * as backend from './api/backend.js';
import { backgroundUpdate } from './lib/live.js';
import { castNames, count } from './lib/plan.js';

/** How often to look for changes made elsewhere: by the Rovo agent, another person or in Jira. */
const CHECK_EVERY_MS = 5000;

const NOTHING = Object.freeze({ rainDates: [], castOut: [], extraWeek: false });

const hasDisruption = (d) => d.rainDates.length > 0 || d.castOut.length > 0;

/** Drops marks for days or people that no longer exist after a reload. */
function prune(disruption, schedule) {
  const names = castNames(schedule.scenes);
  const rainDates = disruption.rainDates.filter((d) => schedule.days.includes(d));
  const castOut = disruption.castOut.filter((c) => schedule.days.includes(c.date) && names.includes(c.name));
  return rainDates.length || castOut.length ? { rainDates, castOut, extraWeek: disruption.extraWeek } : NOTHING;
}

export function useBoard() {
  const [schedule, setSchedule] = useState(null);
  // How many scenes of the shoot Jira did not return: deleted, or hidden from this user.
  const [missing, setMissing] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [disruption, setDisruption] = useState(NOTHING);
  // The latest answer to a simulation, remembered together with what was asked.
  const [answer, setAnswer] = useState({ for: null, plan: null, error: '' });
  // The one slow action in progress: 'load', 'sample', 'apply' or ''.
  const [busy, setBusy] = useState('');
  // The message about the last action. See components/Notice.jsx for the kinds.
  const [notice, setNotice] = useState(null);

  // The marks behind a plan that was not fully applied. A partial approval clears the marks
  // from the screen, but "Make a new plan" and "Reload board" need them again.
  const unfinished = useRef(NOTHING);
  const marksToPlan = (current) => (hasDisruption(current) ? current : unfinished.current);

  // A ref changes immediately, unlike state, so a fast double click cannot start two runs.
  const running = useRef(false);
  // Counts those runs, so that a background check can tell that one started after it did.
  const runs = useRef(0);
  const exclusive = useCallback(async (label, task) => {
    if (running.current) return;
    running.current = true;
    runs.current += 1;
    setBusy(label);
    try {
      await task();
    } finally {
      running.current = false;
      setBusy('');
    }
  }, []);

  const reload = useCallback(
    () =>
      exclusive('load', async () => {
        setLoadError('');
        const response = await backend.getSchedule();
        if (response.ok) {
          setSchedule(response.schedule);
          setMissing(response.missing);
          setNotice(null);
          // A new object, even with the same marks, makes the effect below plan again.
          setDisruption((current) => ({ ...prune(marksToPlan(current), response.schedule) }));
        } else {
          setLoadError(response.error.message);
        }
      }),
    [exclusive],
  );

  useEffect(() => {
    reload();
  }, [reload]);

  // Ask for a new plan whenever the disruption changes. "stale" is set when the user has
  // changed it again before the answer arrived, and then that answer is thrown away.
  useEffect(() => {
    if (!hasDisruption(disruption)) return undefined;
    let stale = false;
    backend.simulateDisruption(disruption).then((response) => {
      if (stale) return;
      setAnswer(
        response.ok
          ? { for: disruption, plan: response.plan, error: '' }
          : { for: disruption, plan: null, error: response.error.message },
      );
    });
    return () => {
      stale = true;
    };
  }, [disruption]);

  // Keep the board up to date without a page refresh. A failed check says nothing: the next
  // one is seconds away, and any action the user takes reports its own errors.
  const latest = useRef(null);
  latest.current = { schedule, notice, disruption };
  useEffect(() => {
    let stopped = false;
    let timer;
    const check = async () => {
      if (document.visibilityState === 'visible' && !running.current && latest.current.schedule) {
        const runsBefore = runs.current;
        const response = await backend.getSchedule();
        // If the user started something meanwhile, this answer may already be out of date.
        if (!stopped && response.ok && !running.current && runs.current === runsBefore) {
          const now = latest.current;
          setMissing(response.missing);
          const update = backgroundUpdate({
            shown: now.schedule,
            latest: response.schedule,
            notice: now.notice,
            proposing: hasDisruption(now.disruption),
          });
          if (update?.showSchedule) setSchedule(response.schedule);
          if (update) setNotice(update.notice);
        }
      }
      // Wait for each answer before timing the next check, so that slow ones never pile up.
      if (!stopped) timer = setTimeout(check, CHECK_EVERY_MS);
    };
    timer = setTimeout(check, CHECK_EVERY_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const active = hasDisruption(disruption);
  const current = active && answer.for === disruption;
  const plan = current ? answer.plan : null;
  const planError = current ? answer.error : '';
  const planning = active && !current;

  /** Every change to the marks also clears the message about an earlier action. */
  const change = (update) => {
    if (running.current) return;
    unfinished.current = NOTHING;
    setNotice(null);
    // An extra week only means something together with a mark, so it goes when the last one does.
    setDisruption((current) => {
      const next = typeof update === 'function' ? update(current) : update;
      return hasDisruption(next) ? next : NOTHING;
    });
  };

  const toggleRain = (date) =>
    change((d) => ({
      ...d,
      rainDates: d.rainDates.includes(date) ? d.rainDates.filter((x) => x !== date) : [...d.rainDates, date].sort(),
    }));

  const addCastOut = (name, dates) =>
    change((d) => {
      const added = dates.filter((date) => !d.castOut.some((c) => c.name === name && c.date === date));
      return added.length ? { ...d, castOut: [...d.castOut, ...added.map((date) => ({ name, date }))] } : d;
    });

  const removeCastOut = (name, date) =>
    change((d) => ({ ...d, castOut: d.castOut.filter((c) => !(c.name === name && c.date === date)) }));

  /** Lets scenes that fit nowhere use the week after the shoot. */
  const setExtraWeek = (extraWeek) => change((d) => ({ ...d, extraWeek }));

  /** Discard happens only in the board. Nothing was written, so there is nothing to undo. */
  const discard = () => change(NOTHING);

  /** Plan the same marks again, after an error or an expired plan. */
  const planAgain = () => {
    const marks = marksToPlan(disruption); // read before change() forgets them
    change({ ...prune(marks, schedule) });
  };

  /** Approve, and also Retry: both send the same planId. */
  const approve = (planId) =>
    exclusive('apply', async () => {
      if (hasDisruption(disruption)) unfinished.current = disruption;
      const response = await backend.applyPlan(planId);
      if (response.ok) {
        setSchedule(response.schedule);
        setLoadError('');
        if (!response.failed.length) unfinished.current = NOTHING;
        setDisruption(NOTHING);
        setNotice(
          response.failed.length
            ? { kind: 'partial', planId, updated: response.updated, failed: response.failed }
            : { kind: 'approved', updated: response.updated },
        );
        return;
      }
      const { code, message } = response.error;
      const kind =
        {
          [ERRORS.SCHEDULE_CHANGED]: 'changed',
          [ERRORS.PLAN_NOT_FOUND]: 'expired',
          [backend.NO_ANSWER]: 'unknown',
        }[code] ?? 'failed';
      // After a failed retry, keep the list of what was and was not updated ("previous").
      setNotice((old) => ({ kind, planId, message, previous: old?.kind === 'partial' ? old : old?.previous }));
    });

  /**
   * Adds or changes a scene. Resolves with an error message for the form, or '' if it worked.
   * An open proposal was made for the old scenes, so it is planned again.
   */
  const saveScene = async (input) => {
    const { scene, before } = input;
    let problem = 'Rain Plan is busy. Try again in a moment.';
    await exclusive('scene', async () => {
      const response = await backend.saveScene(input);
      problem = '';
      if (!response.ok) {
        problem =
          response.error.code === backend.NO_ANSWER
            ? 'We could not confirm that the scene was saved. Check the board before you try again.'
            : response.error.message;
        return;
      }
      setSchedule(response.schedule);
      setDisruption((current) => ({ ...prune(current, response.schedule) }));
      setNotice({ kind: 'success', message: before ? `Scene ${before.sceneNumber}, ${scene.title}, was updated in Jira.` : `${scene.title} was added to Jira as ${response.key}.` });
    });
    return problem;
  };

  const removeMissing = () =>
    exclusive('scene', async () => {
      const response = await backend.removeMissingScenes();
      if (!response.ok) {
        setNotice({ kind: 'error', message: response.error.message });
        return;
      }
      setSchedule(response.schedule);
      setMissing(0);
      setDisruption((current) => ({ ...prune(current, response.schedule) }));
      setNotice({ kind: 'success', message: `${count(response.removed, 'missing scene')} taken out of the shoot.` });
    });

  const loadSample = (reset) =>
    exclusive('sample', async () => {
      setNotice(null);
      const response = await backend.loadSampleShoot(reset);
      if (!response.ok) {
        setNotice({ kind: 'error', message: response.error.message });
        return;
      }
      setSchedule(response.schedule);
      setLoadError('');
      unfinished.current = NOTHING;
      setDisruption(NOTHING);
      setNotice({
        kind: 'success',
        message: reset
          ? 'The sample shoot was reset to its original week.'
          : `The sample shoot is ready. ${count(response.created, 'scene')} added to Jira.`,
      });
    });

  return {
    schedule, missing, loadError, disruption, plan, planError, planning, busy, notice,
    reload, toggleRain, addCastOut, removeCastOut, setExtraWeek, discard, planAgain, approve, loadSample, saveScene, removeMissing,
    dismiss: () => {
      unfinished.current = NOTHING;
      setNotice(null);
    },
  };
}
