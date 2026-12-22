/**
 * The board's state and actions, kept apart from the screens that draw them.
 *
 * The important rule: a plan is only ever shown (and approved) if it was made for exactly
 * the disruption that is switched on now.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ERRORS } from '../../../src/shared/contracts.js';
import * as backend from './api/backend.js';
import { castNames, count } from './lib/plan.js';

const NOTHING = Object.freeze({ rainDates: [], castOut: [] });

const hasDisruption = (d) => d.rainDates.length > 0 || d.castOut.length > 0;

/** Drops marks for days or people that no longer exist after a reload. */
function prune(disruption, schedule) {
  const names = castNames(schedule.scenes);
  const rainDates = disruption.rainDates.filter((d) => schedule.days.includes(d));
  const castOut = disruption.castOut.filter((c) => schedule.days.includes(c.date) && names.includes(c.name));
  return rainDates.length || castOut.length ? { rainDates, castOut } : NOTHING;
}

export function useBoard() {
  const [schedule, setSchedule] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [disruption, setDisruption] = useState(NOTHING);
  // The latest answer to a simulation, remembered together with what was asked.
  const [answer, setAnswer] = useState({ for: null, plan: null, error: '' });
  // The one slow action in progress: 'load', 'sample', 'apply' or ''.
  const [busy, setBusy] = useState('');
  // The message about the last action. See components/Notice.jsx for the kinds.
  const [notice, setNotice] = useState(null);

  // A ref changes immediately, unlike state, so a fast double click cannot start two runs.
  const running = useRef(false);
  const exclusive = useCallback(async (label, task) => {
    if (running.current) return;
    running.current = true;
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
          setNotice(null);
          // A new object, even with the same marks, makes the effect below plan again.
          setDisruption((current) => ({ ...prune(current, response.schedule) }));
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

  const active = hasDisruption(disruption);
  const current = active && answer.for === disruption;
  const plan = current ? answer.plan : null;
  const planError = current ? answer.error : '';
  const planning = active && !current;

  /** Every change to the marks also clears the message about an earlier action. */
  const change = (update) => {
    if (running.current) return;
    setNotice(null);
    setDisruption(update);
  };

  const toggleRain = (date) =>
    change((d) => ({
      ...d,
      rainDates: d.rainDates.includes(date) ? d.rainDates.filter((x) => x !== date) : [...d.rainDates, date].sort(),
    }));

  const addCastOut = (name, date) =>
    change((d) =>
      d.castOut.some((c) => c.name === name && c.date === date) ? d : { ...d, castOut: [...d.castOut, { name, date }] },
    );

  const removeCastOut = (name, date) =>
    change((d) => ({ ...d, castOut: d.castOut.filter((c) => !(c.name === name && c.date === date)) }));

  /** Discard happens only in the board. Nothing was written, so there is nothing to undo. */
  const discard = () => change(NOTHING);

  /** Plan the same marks again, after an error or an expired plan. */
  const planAgain = () => change((d) => ({ ...d }));

  /** Approve, and also Retry: both send the same planId. */
  const approve = (planId) =>
    exclusive('apply', async () => {
      const response = await backend.applyPlan(planId);
      if (response.ok) {
        setSchedule(response.schedule);
        setDisruption(NOTHING);
        setNotice(
          response.failed.length
            ? { kind: 'partial', planId, updated: response.updated, failed: response.failed }
            : { kind: 'approved', updated: response.updated },
        );
        return;
      }
      const { code, message } = response.error;
      if (code === ERRORS.SCHEDULE_CHANGED) setNotice({ kind: 'changed', message });
      else if (code === ERRORS.PLAN_NOT_FOUND) setNotice({ kind: 'expired', message });
      else if (code === backend.NO_ANSWER) setNotice({ kind: 'unknown', planId, message });
      // A retry that fails keeps the list of what was and was not updated.
      else setNotice((old) => ({ kind: 'failed', planId, message, previous: old?.kind === 'partial' ? old : old?.previous }));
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
      setDisruption(NOTHING);
      setNotice({
        kind: 'success',
        message: reset
          ? 'The sample shoot was reset to its original week.'
          : `The sample shoot is ready. ${count(response.created, 'scene')} added to Jira.`,
      });
    });

  return {
    schedule, loadError, disruption, plan, planError, planning, busy, notice,
    reload, toggleRain, addCastOut, removeCastOut, discard, planAgain, approve, loadSample,
    dismiss: () => setNotice(null),
  };
}
