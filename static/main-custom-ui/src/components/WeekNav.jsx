import React from 'react';
import { count } from '../lib/plan.js';

/**
 * Left and right arrows around the week number.
 *
 * At either end the arrow is marked with aria-disabled instead of disabled. A disabled button
 * loses the keyboard focus, which would strand someone who is paging with the keyboard.
 */
export default function WeekNav({ weeks, index, onChange }) {
  const arrow = (step, symbol, label) => {
    const atEnd = !weeks[index + step];
    return (
      <button
        type="button"
        className="button week-nav__arrow"
        aria-label={label}
        aria-disabled={atEnd}
        onClick={() => !atEnd && onChange(weeks[index + step].monday)}
      >
        <span aria-hidden="true">{symbol}</span>
      </button>
    );
  };

  // Without this, a move to a week that is not on screen would be easy to miss.
  const elsewhere = weeks.flatMap((week, i) => (i !== index && week.arriving > 0 ? [`${count(week.arriving, 'scene')} moving to Week ${i + 1}`] : []));

  return (
    <div className="row">
      <nav className="week-nav" aria-label="Shoot weeks">
        {arrow(-1, '←', 'Previous week')}
        <span aria-live="polite">
          Week {index + 1}
          <span className="visually-hidden"> of {weeks.length}</span>
        </span>
        {arrow(1, '→', 'Next week')}
      </nav>
      {elsewhere.length > 0 && <span className="week-nav__hint">{elsewhere.join(', ')}</span>}
    </div>
  );
}
