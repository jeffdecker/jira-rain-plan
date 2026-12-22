import React, { useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import { RESOLVERS } from '../../../src/shared/contracts.js';

/**
 * Starter page. It only proves that the installed app works: the page loads, it knows which
 * Jira project it is in, and it can reach the backend. Track B replaces it with the board.
 */
function App() {
  const [projectKey, setProjectKey] = useState('');
  const [backend, setBackend] = useState('Checking the backend...');

  useEffect(() => {
    view
      .getContext()
      .then((context) => setProjectKey(context.extension.project.key))
      .catch(() => setProjectKey('unknown'));

    // Any answer, even "not connected yet", means that the backend was reached.
    invoke(RESOLVERS.getSchedule)
      .then((response) => setBackend(`Backend reached. ${response.error?.message ?? ''}`))
      .catch(() => setBackend('The backend could not be reached.'));
  }, []);

  return (
    <main>
      <h1>Rain Plan is installed</h1>
      <p>Project: {projectKey || 'Loading...'}</p>
      <p>{backend}</p>
    </main>
  );
}

export default App;
