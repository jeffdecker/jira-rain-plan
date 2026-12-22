import React, { useState } from 'react';

/**
 * A quiet button with its own confirmation step. We do not use window.confirm() because the
 * Forge iframe can block it.
 */
export default function ResetSample({ busy, onReset }) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button type="button" className="button button--quiet" disabled={Boolean(busy)} onClick={() => setAsking(true)}>
        {busy === 'sample' ? 'Resetting…' : 'Reset sample shoot'}
      </button>
    );
  }

  return (
    <div className="confirm" role="alertdialog" aria-labelledby="reset-question" onKeyDown={(e) => e.key === 'Escape' && setAsking(false)}>
      <p id="reset-question">Put the sample scenes back to their original days, in the coming week? This changes those issues in Jira.</p>
      <div className="row">
        <button
          type="button"
          className="button button--danger"
          onClick={() => {
            setAsking(false);
            onReset();
          }}
        >
          Yes, reset
        </button>
        {/* Cancel gets the focus, so pressing Enter by habit changes nothing. */}
        <button type="button" className="button" autoFocus onClick={() => setAsking(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
