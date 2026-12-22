import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSampleShoot } from '../../src/shared/sample-shoot.js';
import { backgroundUpdate, describeChange } from '../../static/main-custom-ui/src/lib/live.js';

const { days, castUnavailable, scenes } = buildSampleShoot('2026-12-28');
const shown = { days, castUnavailable, scenes: scenes.map((s, i) => ({ ...s, id: String(i + 1), key: `RAIN-${i + 1}` })) };
const change = (index, fields) => ({ ...shown, scenes: shown.scenes.map((s, i) => (i === index ? { ...s, ...fields } : s)) });
const moved = change(6, { shootDate: '2026-12-28' });
const update = (input) => backgroundUpdate({ shown, latest: moved, notice: null, proposing: false, ...input });

test('an identical schedule changes nothing on the board', () => {
  assert.equal(describeChange(shown, structuredClone(shown)), '');
  assert.equal(update({ latest: structuredClone(shown) }), null);
});

test('a moved scene is named, and any other change is still noticed', () => {
  assert.equal(describeChange(shown, moved), 'New shoot days in Jira for RAIN-7.');
  assert.equal(describeChange(shown, change(0, { minutes: 200 })), 'The scenes in Jira changed.');
  assert.equal(describeChange(shown, { ...shown, scenes: shown.scenes.slice(1) }), 'The scenes in Jira changed.');
});

test('the board shows the new schedule when no proposal is open', () => {
  assert.equal(update().showSchedule, true);
  assert.equal(update().notice.kind, 'updated');
  assert.equal(update({ notice: { kind: 'approved' } }).showSchedule, true);
});

test('an open proposal is not swapped, but the user is told', () => {
  assert.equal(update({ proposing: true }).showSchedule, false);
  assert.equal(update({ proposing: true }).notice.kind, 'changed');
});

test('a notice that needs a decision is never replaced', () => {
  for (const kind of ['partial', 'changed', 'unknown', 'failed', 'expired', 'error']) {
    assert.equal(update({ notice: { kind } }), null, kind);
  }
});
