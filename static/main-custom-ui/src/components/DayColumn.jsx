import React from 'react';
import { MAX_MINUTES_PER_DAY } from '../../../../src/shared/contracts.js';
import { formatDay } from '../../../../src/shared/dates.js';
import Strip from './Strip.jsx';

/** One shoot day: its heading, planned minutes and strips. */
export default function DayColumn({ column, rained, castOut }) {
  const { date, minutes, minutesBefore, scenes, left, unavailable } = column;
  const headingId = `day-${date}`;

  return (
    <section className={`day${rained ? ' day--rain' : ''}`} aria-labelledby={headingId}>
      <header className="day__header">
        <h3 id={headingId}>{formatDay(date)}</h3>
        <p className="day__minutes">
          <strong>{minutes}</strong> of {MAX_MINUTES_PER_DAY} min
          {minutes !== minutesBefore && <span> (was {minutesBefore})</span>}
        </p>
        {/* A native element, so the bar needs no inline style (the manifest forbids those). */}
        <progress
          className="day__bar"
          max={MAX_MINUTES_PER_DAY}
          value={Math.min(minutes, MAX_MINUTES_PER_DAY)}
          aria-label={`Planned time on ${formatDay(date)}`}
        />
        {rained && <p className="day__flag">Rained out</p>}
        {castOut.map((name) => (
          <p className="day__flag" key={name}>
            {name} is out
          </p>
        ))}
        {unavailable.length > 0 && <p className="day__away">Not available: {unavailable.join(', ')}</p>}
      </header>

      {scenes.length > 0 ? (
        <ul className="day__strips">
          {scenes.map((scene) => (
            <Strip key={scene.id} scene={scene} />
          ))}
        </ul>
      ) : (
        <p className="day__empty">No scenes on this day.</p>
      )}

      {left.length > 0 && (
        <ul className="day__left" aria-label={`Scenes leaving ${formatDay(date)}`}>
          {left.map((item) => (
            <li key={item.id}>
              Scene {item.sceneNumber} {item.toDate ? `moves to ${formatDay(item.toDate)}` : 'is not scheduled'}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
