import React from 'react';

/**
 * A left or right arrow for paging.
 *
 * At either end it is marked with aria-disabled instead of disabled. A disabled button loses
 * the keyboard focus, which would strand someone who is paging with the keyboard.
 */
export default function Arrow({ symbol, label, atEnd, onClick }) {
  return (
    <button type="button" className="button arrow" aria-label={label} aria-disabled={atEnd} onClick={() => !atEnd && onClick()}>
      <span aria-hidden="true">{symbol}</span>
    </button>
  );
}
