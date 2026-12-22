/**
 * Small in-memory stand-ins for Jira, Forge storage and the engine, so that the backend can
 * be tested with Node alone. Nothing here does any scheduling.
 */
import { ForgeKvsAPIError } from '@forge/kvs';
import { RESOLVERS, SCENE_PROPERTY_KEY, storageKeys } from '../../src/shared/contracts.js';
import { createResolvers } from '../../src/backend/resolvers.js';

export const PROJECT = '10000';
export const USER = 'account-producer';
export const DAYS = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'];

const reply = (status, body = {}, headers = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: new Headers(headers),
  json: async () => structuredClone(body),
});

export function fakeJira() {
  const jira = {
    issues: new Map(),
    calls: [],
    admin: true,
    canCreate: true,
    canEdit: true,
    nextId: 20000,
    /** Set to (call) => response | undefined to override an answer. */
    intercept: null,
    /** IDs of issues the current user cannot see. */
    hidden: new Set(),
    /** Projects the current user can see. Any other one answers 404. */
    projects: [{ id: PROJECT, key: 'RAIN' }],

    add({ projectId = PROJECT, summary = 'Scene', labels = [], property, duedate }) {
      const id = String((jira.nextId += 1));
      const issue = { id, key: `RAIN-${id}`, projectId, summary, labels, duedate, property };
      jira.issues.set(id, issue);
      return issue;
    },

    scene(number) {
      return [...jira.issues.values()].find((issue) => issue.property?.sceneNumber === number);
    },

    /** Requests that change something in Jira. */
    writes() {
      return jira.calls.filter(
        (call) => call.method === 'PUT' || (call.method === 'POST' && call.path === '/rest/api/3/issue/bulk'),
      );
    },

    async request(route, options) {
      const url = new URL(route.value, 'https://jira.test');
      const call = {
        method: options.method,
        path: url.pathname,
        query: url.searchParams,
        body: options.body ? JSON.parse(options.body) : undefined,
      };
      jira.calls.push(call);
      // Let other requests run in between, as they would over a network.
      await new Promise((resolve) => setImmediate(resolve));
      return jira.intercept?.(call) ?? answer(call);
    },
  };

  const visible = (id) => (jira.hidden.has(id) ? undefined : jira.issues.get(id));

  function answer({ method, path, query, body }) {
    if (path === '/rest/api/3/issue/bulkfetch') {
      const issues = body.issueIdsOrKeys.map(visible).filter(Boolean);
      return reply(200, {
        issueErrors: [],
        issues: issues.map((issue) => ({
          id: issue.id,
          key: issue.key,
          fields: {
            summary: issue.summary,
            project: { id: issue.projectId },
            labels: issue.labels,
            duedate: issue.duedate ?? null,
          },
          properties: issue.property ? { [SCENE_PROPERTY_KEY]: issue.property } : {},
        })),
      });
    }
    const projectRef = path.match(/^\/rest\/api\/3\/project\/([^/]+)$/)?.[1];
    if (method === 'GET' && projectRef) {
      const project = jira.projects.find((p) => p.id === projectRef || p.key === projectRef);
      return project ? reply(200, project) : reply(404);
    }
    if (path === '/rest/api/3/search/jql' && body.jql.includes('creator = currentUser()')) {
      return reply(200, { issues: [...jira.issues.values()].filter((i) => !jira.hidden.has(i.id)).map(({ id }) => ({ id })) });
    }
    if (path === '/rest/api/3/search/jql') {
      const projectId = body.jql.match(/^project = (\d+) /)[1];
      const found = [...jira.issues.values()].filter(
        (i) => i.projectId === projectId && i.labels.includes('rain-plan-sample') && !jira.hidden.has(i.id),
      );
      return reply(200, { issues: found.map(({ id }) => ({ id })) });
    }
    if (path === '/rest/api/3/mypermissions') {
      const have = { ADMINISTER_PROJECTS: jira.admin, CREATE_ISSUES: jira.canCreate, EDIT_ISSUES: jira.canEdit };
      const keys = query.get('permissions').split(',');
      return reply(200, {
        permissions: Object.fromEntries(keys.map((key) => [key, { havePermission: have[key] }])),
      });
    }
    if (path === '/rest/api/3/issuetype/project') {
      return reply(200, [
        { id: '1', name: 'Story', subtask: false, hierarchyLevel: 0 },
        { id: '2', name: 'Task', subtask: false, hierarchyLevel: 0 },
      ]);
    }
    if (path.startsWith('/rest/api/3/issue/createmeta/')) {
      return reply(200, {
        fields: ['project', 'issuetype', 'summary', 'labels', 'duedate'].map((fieldId) => ({
          fieldId,
          required: ['project', 'issuetype', 'summary'].includes(fieldId),
        })),
      });
    }
    if (path === '/rest/api/3/issue/bulk') {
      const issues = body.issueUpdates.map(({ fields, properties }) => {
        const { id, key } = jira.add({
          projectId: fields.project.id,
          summary: fields.summary,
          labels: fields.labels ?? [],
          duedate: fields.duedate,
          property: properties[0].value,
        });
        return { id, key };
      });
      return reply(201, { issues, errors: [] });
    }
    const [, id, property] = path.match(/^\/rest\/api\/3\/issue\/(\d+)(\/properties\/.+)?$/) ?? [];
    if (method === 'PUT' && id) {
      const issue = visible(id);
      if (!issue) return reply(404);
      if (!jira.canEdit) return reply(403);
      if (property) issue.property = body;
      else {
        Object.assign(issue, body.fields);
        if (body.properties) issue.property = body.properties[0].value;
      }
      return reply(204);
    }
    throw new Error(`The fake Jira has no ${method} ${path}`);
  }

  return jira;
}

export function fakeKvs() {
  const data = new Map();
  return {
    data,
    async get(key) {
      return structuredClone(data.get(key));
    },
    async set(key, value, options = {}) {
      if (options.keyPolicy === 'FAIL_IF_EXISTS' && data.has(key)) {
        throw new ForgeKvsAPIError({ status: 409 }, { code: 'KEY_ALREADY_EXISTS', message: 'exists' });
      }
      data.set(key, structuredClone(value));
    },
    async delete(key) {
      data.delete(key);
    },
  };
}

/** An "engine" that moves the listed scenes: { sceneNumber: dayPosition }. */
export function fakeEngine(targets) {
  const engine = (schedule, disruption) => {
    engine.received = { schedule, disruption };
    return {
      blocked: [],
      moves: schedule.scenes
        .filter((scene) => scene.sceneNumber in engine.targets)
        .map((scene) => ({
          id: scene.id,
          sceneNumber: scene.sceneNumber,
          fromDate: scene.shootDate,
          toDate: schedule.days[engine.targets[scene.sceneNumber]],
          reasons: [],
          reasonText: 'Moved by the fake engine.',
        })),
      unscheduled: [],
      optimal: true,
    };
  };
  engine.targets = targets;
  return engine;
}

/** A backend wired to fakes. call() goes through the same code as a real invoke(). */
export function setup({ targets = { 10: 0, 11: 1 } } = {}) {
  let ids = 0;
  const world = {
    jira: fakeJira(),
    kvs: fakeKvs(),
    engine: fakeEngine(targets),
    time: Date.parse('2026-12-22T15:00:00Z'), // a Tuesday
  };
  world.deps = {
    engine: world.engine,
    requestJira: world.jira.request,
    kvs: world.kvs,
    now: () => world.time,
    sleep: async (ms) => {
      world.time += ms;
    },
    newId: () => `plan-${(ids += 1)}`,
  };
  const resolvers = createResolvers(world.deps);

  world.call = (name, payload = {}, { projectId = PROJECT, accountId = USER } = {}) =>
    resolvers[name]({
      payload,
      context: { accountId, extension: { project: { id: projectId, key: 'RAIN' } } },
    });
  world.load = (payload, who) => world.call(RESOLVERS.loadSampleShoot, payload, who);
  world.read = (who) => world.call(RESOLVERS.getSchedule, {}, who);
  world.simulate = (payload = { rainDates: [DAYS[3]], castOut: [] }, who) =>
    world.call(RESOLVERS.simulateDisruption, payload, who);
  world.apply = (planId, who) => world.call(RESOLVERS.applyPlan, { planId }, who);
  world.record = () => world.kvs.data.get(storageKeys.shoot(PROJECT));
  /** Loads the sample shoot and makes a plan that moves scenes 10 and 11. */
  world.planned = async () => {
    await world.load();
    const { plan } = await world.simulate();
    world.jira.calls.length = 0;
    return plan;
  };
  return world;
}

/** An intercept that answers with a status for property writes to the given scenes. */
export function failSceneWrites(jira, status, numbers) {
  return (call) => {
    const id = call.path.match(/\/issue\/(\d+)\/properties\//)?.[1];
    if (call.method === 'PUT' && id && numbers.includes(jira.issues.get(id).property.sceneNumber)) {
      return reply(status);
    }
  };
}

export { reply };
