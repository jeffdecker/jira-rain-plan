/**
 * Names and shapes shared by the engine, the Jira backend and the board.
 * CONTRACTS.md explains how they are used. Only the orchestrator changes this file.
 *
 * Keep this file free of Forge and Node imports: the board bundles it for the browser.
 */

/** Names the board passes to invoke(), and the backend passes to resolver.define(). */
export const RESOLVERS = Object.freeze({
  getSchedule: 'getSchedule',
  loadSampleShoot: 'loadSampleShoot',
  simulateDisruption: 'simulateDisruption',
  applyPlan: 'applyPlan',
  getSceneDetails: 'getSceneDetails',
  saveSceneDetails: 'saveSceneDetails',
  removeScene: 'removeScene',
  removeMissingScenes: 'removeMissingScenes',
});

/** The rovo:agent in manifest.yml. The board needs both to open Rovo chat with our agent. */
export const AGENT = Object.freeze({ key: 'rain-plan-agent', name: 'Rain Plan' });

/** Issue property that holds a scene's details. The shoot day is the issue's due date. */
export const SCENE_PROPERTY_KEY = 'rain-plan-scene';

/** Jira label on every issue created by "Load sample shoot". */
export const SAMPLE_LABEL = 'rain-plan-sample';

/** The most planned minutes a shoot day can hold. */
export const MAX_MINUTES_PER_DAY = 600;

/** Keys in Forge key-value storage. Project IDs are used because project keys can change. */
export const storageKeys = Object.freeze({
  shoot: (projectId) => `shoot:${projectId}`,
  plan: (planId) => `plan:${planId}`,
});

/** Why a scene is blocked, was moved, or cannot go on a day. */
export const REASONS = Object.freeze({
  RAIN: 'RAIN', // an exterior scene on a rained-out day
  CAST_OUT: 'CAST_OUT', // a cast member is out because of this disruption
  CAST_UNAVAILABLE: 'CAST_UNAVAILABLE', // a cast member was never available that day
  DAY_FULL: 'DAY_FULL', // the day would go over MAX_MINUTES_PER_DAY
  MAKE_ROOM: 'MAKE_ROOM', // an unblocked scene moved so that a blocked one fits
});

/** Codes in a failed resolver response. Show users the message, never the code. */
export const ERRORS = Object.freeze({
  INVALID_INPUT: 'INVALID_INPUT',
  NO_PERMISSION: 'NO_PERMISSION',
  PLAN_NOT_FOUND: 'PLAN_NOT_FOUND', // unknown, expired, or made by someone else
  SCHEDULE_CHANGED: 'SCHEDULE_CHANGED', // the fingerprint no longer matches
  JIRA_ERROR: 'JIRA_ERROR',
  NOT_READY: 'NOT_READY', // only used by the starter app, until the backend is merged
});

/**
 * What is stored in the rain-plan-scene issue property.
 * @typedef {object} SceneRecord
 * @property {number} sceneNumber
 * @property {string[]} cast
 * @property {string} location
 * @property {'INT'|'EXT'} setting
 * @property {'DAY'|'NIGHT'} time
 * @property {number} minutes
 * @property {string} shootDate YYYY-MM-DD. Counts only while the issue has no due date.
 * @property {true} [own] Only on tickets that the user made into scenes, which the sample shoot never touches
 */

/**
 * A scene as the engine and the board see it: the record plus its Jira issue.
 * @typedef {SceneRecord & {id: string, key: string, title: string}} Scene
 * id is the Jira issue ID and identifies the scene. title is the issue summary.
 */

/**
 * @typedef {object} CastDay
 * @property {string} name
 * @property {string} date YYYY-MM-DD
 */

/**
 * @typedef {object} Schedule
 * @property {string[]} days Every shoot day in date order, including days with no scenes
 * @property {Scene[]} scenes
 * @property {CastDay[]} castUnavailable Known absences, before any disruption
 */

/**
 * @typedef {object} Disruption
 * @property {string[]} rainDates
 * @property {CastDay[]} castOut
 */

/**
 * @typedef {object} Reason
 * @property {keyof typeof REASONS} code
 * @property {string} date The day the reason applies to
 * @property {string} [name] The cast member, for the two cast codes
 */

/**
 * The engine's answer.
 * @typedef {object} PlanResult
 * @property {{id: string, sceneNumber: number, reasons: Reason[]}[]} blocked
 * @property {{id: string, sceneNumber: number, fromDate: string, toDate: string, reasons: Reason[], reasonText: string}[]} moves
 * @property {{id: string, sceneNumber: number, fromDate: string, reasons: Reason[], reasonText: string}[]} unscheduled
 * @property {boolean} optimal false means the search hit its cap: show "Best plan found"
 */

/**
 * What the backend stores and returns: the engine's answer plus what Approve needs.
 * extraWeek says whether the user allowed an extra week, and addedDays lists the new shoot
 * days that the plan uses. They are not shoot days until the plan is approved.
 * @typedef {PlanResult & {planId: string, disruption: Disruption, extraWeek: boolean, addedDays: string[]}} Plan
 */
