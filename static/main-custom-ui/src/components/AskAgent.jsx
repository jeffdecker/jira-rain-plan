import React, { useEffect, useState } from 'react';
import { isRovoOn, openAgent } from '../api/rovo.js';

/**
 * Opens Rovo chat with the Rain Plan agent already selected. Jira's own "Ask Rovo" button
 * opens the general assistant, which knows nothing about the shoot.
 */
export default function AskAgent() {
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    isRovoOn().then((on) => current && setVisible(on));
    return () => {
      current = false;
    };
  }, []);

  if (!visible) return null;

  return (
    <div className="ask-agent">
      <button type="button" className="button" onClick={async () => setFailed(!(await openAgent()))}>
        Ask the Rain Plan agent
      </button>
      {failed && (
        <p className="hint" role="alert">
          The chat did not open. Click Ask Rovo at the top of the page, then switch to the Rain Plan agent.
        </p>
      )}
    </div>
  );
}
