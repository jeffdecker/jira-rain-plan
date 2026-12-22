import React from 'react';
import { formatDay } from '../../../../src/shared/dates.js';
import { bySceneNumber, count, reasonSentence } from '../lib/plan.js';

/** The proposed plan: what is blocked, what moves, what is left over, and the decision. */
export default function ProposalPanel({ schedule, plan, busy, onApprove, onDiscard }) {
  const applying = busy === 'apply';
  const scenes = new Map(schedule.scenes.map((s) => [s.id, s]));
  const moves = new Map(plan.moves.map((m) => [m.id, m]));
  const blockedIds = new Set(plan.blocked.map((b) => b.id));
  // Scenes that were not blocked but have to move so that a blocked one fits.
  const alsoMoving = plan.moves.filter((m) => !blockedIds.has(m.id));
  const unscheduled = [...plan.unscheduled].sort(bySceneNumber);
  // Blocked scenes with no new day are listed once, under "Unscheduled".
  const blockedAndMoving = plan.blocked.filter((b) => moves.has(b.id));
  const name = (item) => `Scene ${item.sceneNumber}: ${scenes.get(item.id)?.title ?? ''}`;

  const discard = (label) => (
    <button type="button" className="button" disabled={applying} onClick={onDiscard}>
      {label}
    </button>
  );

  if (!plan.blocked.length && !plan.moves.length && !unscheduled.length) {
    return (
      <section className="panel proposal proposal--clear" aria-labelledby="proposal-heading">
        <div className="proposal__head">
          <div role="status">
            <h2 id="proposal-heading">Nothing needs to move</h2>
            <p>No scene is affected by what you marked. The schedule stays as it is.</p>
          </div>
          <div className="row">{discard('Clear marks')}</div>
        </div>
      </section>
    );
  }

  return (
    <section className="panel proposal" aria-labelledby="proposal-heading">
      <div className="proposal__head">
        <div role="status">
          <p className="proposal__badge">Proposal only · nothing has been saved</p>
          <h2 id="proposal-heading">
            {[
              plan.moves.length > 0 && `${count(plan.moves.length, 'scene')} to move`,
              unscheduled.length > 0 && `${count(unscheduled.length, 'scene')} without a day`,
            ]
              .filter(Boolean)
              .join(', ')}
          </h2>
          {plan.optimal === false && (
            <p>
              <strong>Best plan found.</strong> There were too many options to check them all, so a plan with fewer moves may exist.
            </p>
          )}
        </div>
        <div className="row">
          {plan.moves.length > 0 && (
            <button type="button" className="button button--primary" disabled={Boolean(busy)} onClick={() => onApprove(plan.planId)}>
              {applying ? 'Updating Jira…' : 'Approve'}
            </button>
          )}
          {discard('Discard')}
        </div>
      </div>

      {blockedAndMoving.length > 0 && (
        <>
          <h3>Blocked, moving to a new day: {count(blockedAndMoving.length, 'scene')}</h3>
          <ul className="findings">
            {blockedAndMoving.map((item) => (
              <li key={item.id}>
                <strong>{name(item)}</strong>
                <span>{item.reasons.map(reasonSentence).join(' ')}</span>
                <span className="findings__result">→ {formatDay(moves.get(item.id).toDate)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {alsoMoving.length > 0 && (
        <>
          <h3>Also moving</h3>
          <ul className="findings">
            {alsoMoving.map((m) => (
              <li key={m.id}>
                <strong>{name(m)}</strong>
                <span>{m.reasonText}</span>
                <span className="findings__result">→ {formatDay(m.toDate)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {unscheduled.length > 0 && (
        <div className="unscheduled">
          <h3>Unscheduled: still needs your decision</h3>
          <p>
            {plan.moves.length > 0 ? 'Approve does not change these scenes.' : 'No scene can be moved, so there is nothing to approve.'} They keep
            their old date in Jira.
          </p>
          <ul className="findings">
            {unscheduled.map((item) => (
              <li key={item.id}>
                <strong>{name(item)}</strong>
                <span>{item.reasonText}</span>
                <span className="findings__result">Stays on {formatDay(item.fromDate)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
