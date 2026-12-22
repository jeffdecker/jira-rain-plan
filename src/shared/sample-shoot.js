import { addDays } from './dates.js';

/**
 * The Coffee Run sample shoot from APP_PLAN.md. All names are fictional.
 *
 * "Load sample shoot", the engine tests and the board's mock data all use this one copy.
 * Keep this file free of Forge and Node imports: the board bundles it for the browser.
 */

// day is the position in the week: 0 is Monday and 4 is Friday.
const SCENES = [
  { sceneNumber: 1, title: 'Morning rush', setting: 'INT', time: 'DAY', location: 'Cafe', cast: ['Maya', 'Theo'], minutes: 150, day: 0 },
  { sceneNumber: 2, title: 'Wrong order', setting: 'INT', time: 'DAY', location: 'Cafe', cast: ['Maya', 'Priya'], minutes: 120, day: 0 },
  { sceneNumber: 3, title: 'Closing time', setting: 'INT', time: 'NIGHT', location: 'Cafe', cast: ['Theo'], minutes: 150, day: 0 },
  { sceneNumber: 4, title: 'The pitch', setting: 'INT', time: 'DAY', location: 'Office', cast: ['Priya', 'Sam'], minutes: 180, day: 1 },
  { sceneNumber: 5, title: 'Elevator silence', setting: 'INT', time: 'DAY', location: 'Office', cast: ['Maya', 'Sam'], minutes: 90, day: 1 },
  { sceneNumber: 6, title: 'Late email', setting: 'INT', time: 'NIGHT', location: 'Office', cast: ['Sam'], minutes: 120, day: 1 },
  { sceneNumber: 7, title: 'The argument', setting: 'INT', time: 'DAY', location: 'Apartment', cast: ['Maya', 'Theo'], minutes: 180, day: 2 },
  { sceneNumber: 8, title: 'Packing boxes', setting: 'INT', time: 'DAY', location: 'Apartment', cast: ['Maya'], minutes: 120, day: 2 },
  { sceneNumber: 9, title: 'Phone call', setting: 'INT', time: 'NIGHT', location: 'Apartment', cast: ['Theo'], minutes: 90, day: 2 },
  { sceneNumber: 10, title: 'Park run', setting: 'EXT', time: 'DAY', location: 'Park', cast: ['Maya', 'Priya'], minutes: 180, day: 3 },
  { sceneNumber: 11, title: 'Bench talk', setting: 'EXT', time: 'DAY', location: 'Park', cast: ['Maya', 'Theo'], minutes: 150, day: 3 },
  { sceneNumber: 12, title: 'Hallway', setting: 'INT', time: 'DAY', location: 'Apartment', cast: ['Priya', 'Theo'], minutes: 90, day: 3 },
  { sceneNumber: 13, title: 'Rooftop finale', setting: 'EXT', time: 'NIGHT', location: 'Rooftop', cast: ['Maya', 'Theo'], minutes: 180, day: 4 },
  { sceneNumber: 14, title: 'Street walk', setting: 'EXT', time: 'DAY', location: 'Street', cast: ['Priya'], minutes: 120, day: 4 },
];
export const SAMPLE_SCENE_COUNT = SCENES.length;

// Priya is unavailable on Wednesday. Sam is available only on Tuesday.
const UNAVAILABLE = [
  { name: 'Priya', day: 2 },
  { name: 'Sam', day: 0 },
  { name: 'Sam', day: 2 },
  { name: 'Sam', day: 3 },
  { name: 'Sam', day: 4 },
];

/**
 * Builds the sample shoot for the week that starts on the given Monday.
 *
 * Each scene gets a placeholder id and key, "sample-1" and so on, which suit tests and mock
 * data. The backend swaps them for the real issue ID and key once the issue exists.
 *
 * @param {string} monday YYYY-MM-DD
 * @returns {import('./contracts.js').Schedule}
 */
export function buildSampleShoot(monday) {
  return {
    days: [0, 1, 2, 3, 4].map((day) => addDays(monday, day)),
    scenes: SCENES.map(({ day, cast, ...scene }) => ({
      ...scene,
      cast: [...cast],
      id: `sample-${scene.sceneNumber}`,
      key: `SAMPLE-${scene.sceneNumber}`,
      shootDate: addDays(monday, day),
    })),
    castUnavailable: UNAVAILABLE.map(({ name, day }) => ({ name, date: addDays(monday, day) })),
  };
}
