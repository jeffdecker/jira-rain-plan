import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NeedsAuthenticationError } from '@forge/api';
import { RESOLVERS } from '../../src/shared/contracts.js';
import { createResolvers } from '../../src/backend/resolvers.js';
import { setup } from './fakes.js';

test('there is one resolver for each name in the contract', () => {
  assert.deepEqual(Object.keys(createResolvers()).sort(), Object.values(RESOLVERS).sort());
});

test('the project and user come from the context, never from the payload', async () => {
  const world = setup();
  await world.load({ projectId: '999', accountId: 'somebody', context: {} });

  assert.ok(world.record());
  assert.equal([...world.jira.issues.values()].every((issue) => issue.projectId === '10000'), true);

  const resolvers = createResolvers(world.deps);
  const result = await resolvers.getSchedule({ payload: { projectId: '10000' }, context: {} });
  assert.equal(result.error.code, 'INVALID_INPUT');
});

test('a request for consent is passed on to Forge, which shows the consent screen', async () => {
  const world = setup();
  await world.load();
  world.deps.requestJira = async () => {
    throw new NeedsAuthenticationError('Authentication Required', 'atlassian-token-service-key');
  };
  const resolvers = createResolvers(world.deps);
  const context = { accountId: 'a', extension: { project: { id: '10000', key: 'RAIN' } } };

  await assert.rejects(resolvers.getSchedule({ payload: {}, context }), { name: 'NEEDS_AUTHENTICATION_ERR' });
});

test('an unexpected failure gives a plain answer without details', async (t) => {
  t.mock.method(console, 'error', () => {});
  const world = setup();
  await world.load();
  world.engine.targets = null; // makes the fake engine throw

  const result = await world.simulate();

  assert.deepEqual(result, {
    ok: false,
    error: { code: 'JIRA_ERROR', message: 'Something went wrong. Refresh the page and try again.' },
  });
});
