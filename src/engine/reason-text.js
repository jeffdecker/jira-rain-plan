import { MAX_MINUTES_PER_DAY, REASONS } from '../shared/contracts.js';
import { formatDay } from '../shared/dates.js';

/** The sentences a producer reads. Every date goes through formatDay. */

/** Why a scene cannot stay on its day, such as "Maya is out on Wed Dec 30." */
export function describeRuleReasons(reasons) {
  return reasons
    .map(({ code, date, name }) => {
      if (code === REASONS.RAIN) return `Rain on ${formatDay(date)}, and this is an exterior scene.`;
      if (code === REASONS.CAST_OUT) return `${name} is out on ${formatDay(date)}.`;
      return `${name} is not available on ${formatDay(date)}.`;
    })
    .join(' ');
}

/** Why a scene that could have stayed was moved. arrivals are the scenes that took its place. */
export function describeMakeRoom(fromDate, arrivals) {
  const numbers = arrivals.map((scene) => String(scene.sceneNumber));
  return `Moved to make room for scene${numbers.length > 1 ? 's' : ''} ${joinWords(numbers, 'and')} on ${formatDay(fromDate)}.`;
}

/** Why no shoot day works, with the days grouped by cause to keep it short. */
export function describeUnscheduled(scene, reasons, days, overLimitDays) {
  if (scene.minutes > MAX_MINUTES_PER_DAY) {
    return `This scene needs ${scene.minutes} minutes, and a shoot day holds at most ${MAX_MINUTES_PER_DAY}.`;
  }

  const castReasons = reasons.filter((r) => r.name !== undefined);
  const names = [...new Set(castReasons.map((r) => r.name))].sort();

  // One person missing all week explains everything, so say only that.
  const neverThere = names.filter((name) => castReasons.filter((r) => r.name === name).length === days.length);
  if (neverThere.length > 0) {
    return `${joinWords(neverThere, 'and')} ${neverThere.length > 1 ? 'are' : 'is'} not available on any shoot day.`;
  }

  const datesWith = (code, name) => reasons.filter((r) => r.code === code && r.name === name).map((r) => r.date);
  const listDays = (dates, word) => joinWords(dates.map(formatDay), word);

  const sentences = ['No shoot day works.'];
  const rain = datesWith(REASONS.RAIN);
  if (rain.length > 0) sentences.push(`Rain on ${listDays(rain, 'and')}, and this is an exterior scene.`);

  for (const name of names) {
    const out = datesWith(REASONS.CAST_OUT, name);
    const unavailable = datesWith(REASONS.CAST_UNAVAILABLE, name);
    if (out.length > 0) sentences.push(`${name} is out on ${listDays(out, 'and')}.`);
    if (unavailable.length > 0) sentences.push(`${name} is not available on ${listDays(unavailable, 'or')}.`);
  }

  const full = datesWith(REASONS.DAY_FULL);
  const noRoom = full.filter((date) => !overLimitDays.includes(date));
  const overLimit = full.filter((date) => overLimitDays.includes(date));
  if (noRoom.length > 0) sentences.push(`Not enough time for its ${scene.minutes} minutes on ${listDays(noRoom, 'or')}.`);
  if (overLimit.length > 0) {
    sentences.push(`${listDays(overLimit, 'and')} already had more than ${MAX_MINUTES_PER_DAY} minutes planned.`);
  }
  return sentences.join(' ');
}

/** joinWords(['a', 'b', 'c'], 'and') is 'a, b and c'. */
function joinWords(words, lastWord) {
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} ${lastWord} ${words.at(-1)}`;
}
