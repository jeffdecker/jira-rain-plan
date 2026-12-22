/**
 * The only file that talks to Jira.
 *
 * Every path is built with the route`` tag, which escapes the values put into it, and every
 * response status is checked.
 */
import { route } from '@forge/api';
import { ERRORS, SAMPLE_LABEL, SCENE_PROPERTY_KEY } from '../shared/contracts.js';
import { AppError, NO_PERMISSION_MESSAGE } from './errors.js';

// A resolver is stopped after 25 seconds. Stop waiting and writing well before that, so
// there is still time to save what happened and answer.
const TIME_BUDGET_MS = 18_000;
const MAX_ATTEMPTS = 3;
// The most issues one bulkfetch request is sure to accept.
const BULK_FETCH_SIZE = 100;

function errorFor(status) {
  if (status === 401 || status === 403) return new AppError(ERRORS.NO_PERMISSION, NO_PERMISSION_MESSAGE);
  const message =
    status === 429
      ? 'Jira is receiving too many requests. Wait a minute, then try again.'
      : `Jira couldn't complete the request (error ${status}). Try again.`;
  return new AppError(ERRORS.JIRA_ERROR, message);
}

/** For an invocation that calls several core functions: they then share one time budget. */
export function withDeadline(deps) {
  return { ...deps, deadline: deps.now() + TIME_BUDGET_MS };
}

/** Jira's document format for one paragraph. The text is never read as markup or a mention. */
const plainTextDocument = (text) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** The time budget starts when this is created, unless deps already carry a deadline. */
export function createJira({ requestJira, now, sleep, deadline = now() + TIME_BUDGET_MS }) {

  /** One request. A 429 means "not done, ask again later", so it is safe to repeat. */
  async function send(path, { method = 'GET', body } = {}) {
    const options = { method, headers: { Accept: 'application/json' } };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    for (let attempt = 1; ; attempt += 1) {
      const response = await requestJira(path, options);
      if (response.status !== 429 || attempt === MAX_ATTEMPTS) return response;
      // Jira says how many seconds to wait. If that is longer than we have, give up now.
      const seconds = Number(response.headers?.get('Retry-After'));
      const wait = seconds > 0 ? seconds * 1000 : attempt * 1000;
      if (now() + wait >= deadline) return response;
      await sleep(wait);
    }
  }

  /** send(), but any failure status becomes an AppError. */
  async function call(path, options) {
    const response = await send(path, options);
    if (!response.ok) {
      console.warn('Jira request failed with status', response.status);
      throw errorFor(response.status);
    }
    return response;
  }

  const getJson = async (path, options) => (await call(path, options)).json();

  return {
    isOutOfTime: () => now() >= deadline,

    /**
     * The { id, key } of a project, given either one. Jira only answers for projects that the
     * current user can see, and gives the same 404 for "hidden" and "does not exist".
     */
    async getProject(idOrKey) {
      const response = await send(route`/rest/api/3/project/${idOrKey}`);
      if (response.status === 403 || response.status === 404) {
        throw new AppError(
          ERRORS.NO_PERMISSION,
          "That Jira project wasn't found, or you don't have permission to see it. Check the project key.",
        );
      }
      if (!response.ok) throw errorFor(response.status);
      const { id, key } = await response.json();
      return { id: String(id), key };
    },

    /**
     * Reads issues by ID, with their scene property. Issues that were deleted, and issues
     * the user may not see, are both simply left out: Jira does not say which is which.
     */
    async fetchIssues(ids) {
      const issues = [];
      for (let start = 0; start < ids.length; start += BULK_FETCH_SIZE) {
        const page = await getJson(route`/rest/api/3/issue/bulkfetch`, {
          method: 'POST',
          body: {
            issueIdsOrKeys: ids.slice(start, start + BULK_FETCH_SIZE),
            fields: ['summary', 'project', 'labels', 'duedate'],
            properties: [SCENE_PROPERTY_KEY],
          },
        });
        // bulkfetch answers 200 even when it could not load some of the issues.
        if (page.issueErrors?.length) {
          throw new AppError(ERRORS.JIRA_ERROR, "Jira couldn't return every scene. Try again.");
        }
        issues.push(...(page.issues ?? []));
      }
      return issues;
    },

    /** IDs of the project's issues with the sample label. Search can lag behind writes. */
    async findSampleIssueIds(projectId) {
      // projectId was checked to be digits only, so it cannot change the meaning of the JQL.
      const jql = `project = ${projectId} AND labels = "${SAMPLE_LABEL}"`;
      const ids = [];
      let nextPageToken;
      do {
        const page = await getJson(route`/rest/api/3/search/jql`, {
          method: 'POST',
          body: { jql, maxResults: 100, ...(nextPageToken && { nextPageToken }) },
        });
        ids.push(...(page.issues ?? []).map((issue) => String(issue.id)));
        nextPageToken = page.nextPageToken;
      } while (nextPageToken && ids.length < 500);
      return ids;
    },

    /** The current user's permissions in the project, as { CREATE_ISSUES: true, ... }. */
    async getPermissions(projectId, keys) {
      const query = new URLSearchParams({ projectId, permissions: keys.join(',') });
      const { permissions = {} } = await getJson(route`/rest/api/3/mypermissions?${query}`);
      return Object.fromEntries(keys.map((key) => [key, permissions[key]?.havePermission === true]));
    },

    /** Issue types that are neither subtasks nor epics ("level 0" in Jira's terms). */
    async getStandardIssueTypes(projectId) {
      const query = new URLSearchParams({ projectId, level: '0' });
      const types = await getJson(route`/rest/api/3/issuetype/project?${query}`);
      return types.filter((type) => !type.subtask && (type.hierarchyLevel ?? 0) === 0);
    },

    /** The fields that can be set when creating an issue of this type. */
    async getCreateFields(projectId, issueTypeId) {
      const query = new URLSearchParams({ maxResults: '200' });
      const page = await getJson(
        route`/rest/api/3/issue/createmeta/${projectId}/issuetypes/${issueTypeId}?${query}`,
      );
      return page.fields ?? page.results ?? [];
    },

    /**
     * Creates up to 50 issues in one request. Some can fail while others are created, so the
     * answer lists both: { issues, errors }. It is also a 400 answer when all of them fail.
     */
    async createIssues(issueUpdates) {
      const response = await send(route`/rest/api/3/issue/bulk`, { method: 'POST', body: { issueUpdates } });
      if (!response.ok && response.status !== 400) throw errorFor(response.status);
      const { issues = [], errors = [] } = await response.json();
      if (!response.ok && errors.length === 0) throw errorFor(response.status);
      return { issues, errors };
    },

    /** Replaces the whole scene property, so always pass every field. */
    async setSceneProperty(issueId, value) {
      const response = await send(route`/rest/api/3/issue/${issueId}/properties/${SCENE_PROPERTY_KEY}`, {
        method: 'PUT',
        body: value,
      });
      if (!response.ok) {
        // Kept apart from errorFor() so that the caller can count permission failures.
        console.warn('Saving a scene failed with status', response.status);
        throw errorFor(response.status);
      }
    },

    /**
     * Moves a scene to value.shootDate: the due date and the scene property change in one
     * request, so both are saved or neither is. Some projects have no due date. There, the
     * date in the property is the only one.
     *
     * The same request adds the comment, so a retry cannot add it twice. Not everyone may
     * comment, and an issue can be full of comments (413). The move matters more, so a
     * refused request is tried again without the comment.
     */
    async moveScene(issueId, value, { hasDueDate, comment }) {
      const edit = (extra) =>
        send(route`/rest/api/3/issue/${issueId}`, {
          method: 'PUT',
          body: { fields: { duedate: value.shootDate }, properties: [{ key: SCENE_PROPERTY_KEY, value }], ...extra },
        });
      let response = await edit({ update: { comment: [{ add: { body: plainTextDocument(comment) } }] } });
      if ([400, 403, 413].includes(response.status)) response = await edit();
      if (response.ok) return;
      if (response.status === 400 && !hasDueDate) {
        await this.setSceneProperty(issueId, value);
        return;
      }
      console.warn('Moving a scene failed with status', response.status);
      throw errorFor(response.status);
    },

    /**
     * Sets fields such as the due date or summary. A project may not allow a field, so the
     * callers treat a failure here as harmless. Returns false if it did not work.
     */
    async tryEditIssue(issueId, body) {
      try {
        const response = await send(route`/rest/api/3/issue/${issueId}`, { method: 'PUT', body });
        return response.ok;
      } catch {
        return false;
      }
    },
  };
}
