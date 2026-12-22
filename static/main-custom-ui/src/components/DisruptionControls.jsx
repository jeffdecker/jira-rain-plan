import React, { useState } from 'react';
import { formatDay } from '../../../../src/shared/dates.js';
import { castNames, inPages } from '../lib/plan.js';
import Arrow from './Arrow.jsx';

/** The choice that marks someone out on every shoot day, for example for jury duty. */
const EVERY_DAY = 'every-day';

/** How many shoot days the rain buttons show at once: a normal week. */
const DATES_PER_PAGE = 5;

/** Where the producer says what went wrong. Several marks can be on at once. */
export default function DisruptionControls({ schedule, disruption, disabled, onToggleRain, onAddCastOut, onRemoveCastOut, onRemoveExtraWeek, onClear }) {
  const names = castNames(schedule.scenes);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');

  const pages = inPages(schedule.days, DATES_PER_PAGE);
  const [page, setPage] = useState(0);
  // The shoot can get shorter, for example after a reset.
  const shownPage = Math.min(page, pages.length - 1);

  // Ignore a remembered choice that no longer exists, for example after a reset.
  const chosenName = names.includes(name) ? name : '';
  const chosenDate = date === EVERY_DAY || schedule.days.includes(date) ? date : '';

  const marks = [
    ...disruption.rainDates.map((d) => ({ key: `rain-${d}`, label: `Rain on ${formatDay(d)}`, remove: () => onToggleRain(d) })),
    ...disruption.castOut.map((c) => ({
      key: `cast-${c.name}-${c.date}`,
      label: `${c.name} out on ${formatDay(c.date)}`,
      remove: () => onRemoveCastOut(c.name, c.date),
    })),
    ...(disruption.extraWeek ? [{ key: 'extra-week', label: 'Extra week allowed', remove: onRemoveExtraWeek }] : []),
  ];

  const submit = (event) => {
    event.preventDefault();
    if (!chosenName || !chosenDate) return;
    onAddCastOut(chosenName, chosenDate === EVERY_DAY ? schedule.days : [chosenDate]);
    setName('');
    setDate('');
  };

  return (
    <section className="panel controls" aria-labelledby="controls-heading">
      <h2 id="controls-heading">What went wrong?</h2>
      <div className="controls__groups">
        <fieldset disabled={disabled}>
          <legend>Rained out (pick a shoot day)</legend>
          <div className="row">
            {pages.length > 1 && (
              <Arrow symbol="←" label="Earlier shoot days" atEnd={shownPage === 0} onClick={() => setPage(shownPage - 1)} />
            )}
            <div className={pages.length > 1 ? 'dates dates--paged' : 'dates'}>
              {pages[shownPage].map((day) => {
                const on = disruption.rainDates.includes(day);
                return (
                  <button key={day} type="button" className="button button--toggle" aria-pressed={on} onClick={() => onToggleRain(day)}>
                    {on && <span aria-hidden="true">✓ </span>}
                    {formatDay(day)}
                  </button>
                );
              })}
            </div>
            {pages.length > 1 && (
              <Arrow symbol="→" label="Later shoot days" atEnd={shownPage === pages.length - 1} onClick={() => setPage(shownPage + 1)} />
            )}
          </div>
        </fieldset>

        <fieldset disabled={disabled}>
          <legend>Cast member out</legend>
          <form className="row" onSubmit={submit}>
            <label>
              <span className="visually-hidden">Cast member</span>
              <select value={chosenName} onChange={(e) => setName(e.target.value)}>
                <option value="">Cast member…</option>
                {names.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="visually-hidden">Shoot day</span>
              <select value={chosenDate} onChange={(e) => setDate(e.target.value)}>
                <option value="">Shoot day…</option>
                {schedule.days.map((d) => (
                  <option key={d} value={d}>
                    {formatDay(d)}
                  </option>
                ))}
                <option value={EVERY_DAY}>Every shoot day</option>
              </select>
            </label>
            <button type="submit" className="button" disabled={!chosenName || !chosenDate}>
              Mark as out
            </button>
          </form>
        </fieldset>
      </div>

      {marks.length > 0 ? (
        <div className="marks">
          <span className="marks__label">Switched on:</span>
          <ul>
            {marks.map((mark) => (
              <li key={mark.key}>
                <button type="button" className="chip" disabled={disabled} onClick={mark.remove} aria-label={`Remove: ${mark.label}`}>
                  {mark.label} <span aria-hidden="true">✕</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="button button--quiet" disabled={disabled} onClick={onClear}>
            Clear all
          </button>
        </div>
      ) : (
        <p className="hint">Mark rain or a missing cast member to see a proposed plan. Nothing changes in Jira until you approve it.</p>
      )}
    </section>
  );
}
