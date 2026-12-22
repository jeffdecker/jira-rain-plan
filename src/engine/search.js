/**
 * Branch-and-bound search for the best new schedule.
 *
 * "Branch" means trying each day for each scene in turn. "Bound" means giving up on a half-built
 * plan as soon as even its best possible ending could not beat the best plan found so far.
 *
 * Plans are compared in the order set by APP_PLAN.md:
 *   1. fewest scenes unscheduled
 *   2. fewest scenes moved
 *   3. fewest different locations per day, added up over the week
 *   4. earliest days for the moved scenes, then the earlier day for the lowest scene number
 *
 * Why it works in rounds: every blocked scene must move or go unscheduled. So among plans that
 * leave the same number unscheduled, fewest moves means fewest *extra* moves, which are moves of
 * scenes that were not blocked. Round 0 allows no extra moves, round 1 allows one, and so on.
 * A later round can only be better by leaving fewer scenes unscheduled, so the search is finished
 * once no plan could leave fewer.
 *
 * Only blocked scenes can go unscheduled. A scene that can stay where it is never loses its day.
 *
 * Days and locations are numbers here: day 0 is the first shoot day.
 *
 * @typedef {object} SearchScene
 * @property {boolean} blocked
 * @property {number} home The current day
 * @property {number} minutes
 * @property {number} location
 * @property {number[]} options Other days it could go on if there is time, earliest first
 *
 * @param {object} problem
 * @param {SearchScene[]} problem.scenes In scene number order, which the last tie-break uses
 * @param {number[]} problem.room Minutes free on each day once the blocked scenes are taken off
 * @param {number} problem.locationCount
 * @param {number} maxSteps
 * @returns {{dayOf: number[], optimal: boolean}} dayOf[i] is the new day of scene i, or
 *   room.length if it is unscheduled. That number is after every real day, so it sorts last.
 */
export function findBestPlan({ scenes, room: startingRoom, locationCount }, maxSteps) {
  const dayCount = startingRoom.length;
  const UNSCHEDULED = dayCount;
  const UNDECIDED = -1;
  const allBlocked = scenes.flatMap((scene, i) => (scene.blocked ? [i] : []));

  // Unblocked scenes that have somewhere else to go, by day, longest first.
  const movable = startingRoom.map((_, day) =>
    scenes
      .flatMap((s, i) => (!s.blocked && s.home === day && s.options.length > 0 ? [i] : []))
      .sort((a, b) => scenes[b].minutes - scenes[a].minutes || a - b));
  const movableMinutes = movable.map((list) => list.reduce((total, i) => total + scenes[i].minutes, 0));

  // The other blocked scenes fit on no day, even with everything movable out of the way.
  const placeable = allBlocked.filter((i) =>
    scenes[i].options.some((day) => scenes[i].minutes <= startingRoom[day] + movableMinutes[day]));

  // The hardest scenes to place go first, so that dead ends show up early.
  const queue = [...placeable].sort((a, b) =>
    scenes[a].options.length - scenes[b].options.length || scenes[b].minutes - scenes[a].minutes || a - b);

  const totalRoom = startingRoom.reduce((total, minutes) => total + minutes, 0);
  const fewestUnscheduled = allBlocked.length - mostThatFit(placeable.map((i) => scenes[i].minutes), totalRoom);

  // The plan being built. Every change is undone on the way back out of the search.
  const room = [...startingRoom]; // below zero while a day still needs a scene to leave
  const dayOf = scenes.map((scene) => (scene.blocked ? UNDECIDED : scene.home));
  const settled = scenes.map((scene) => scene.blocked || scene.options.length === 0);
  const scenesAt = new Int32Array(dayCount * locationCount); // scenes per day and location
  let locations = 0; // day and location pairs in use
  let positions = 0; // total of the new day numbers of the moved scenes
  let unscheduled = allBlocked.length - placeable.length;
  let extraMoves = 0;
  let roomLeft = totalRoom;

  for (const i of allBlocked) if (!placeable.includes(i)) dayOf[i] = UNSCHEDULED;
  for (const scene of scenes) if (!scene.blocked) addToDay(scene, scene.home);

  let steps = 0;
  let stepLimit = 0;
  let extraMovesAllowed = 0;
  let hitMoveLimit = false; // whether this round turned down a plan only for its extra moves
  const locationSeen = new Int32Array(locationCount); // see beatable()
  let seenMark = 0;

  let best = firstFitPlan();

  // Round 0 may use half of the steps, so that hard cases still get a try at making room.
  let finished = runRound(0, maxSteps / 2);

  // If a finished round turned nothing down for its extra moves, allowing more cannot help.
  while (best.unscheduled > fewestUnscheduled && (!finished || hitMoveLimit)) {
    finished = runRound(extraMovesAllowed + 1, maxSteps);
    if (!finished) break;
  }
  return { dayOf: best.dayOf, optimal: finished };

  /** Searches every plan with up to this many extra moves. False means the steps ran out. */
  function runRound(allowed, limit) {
    extraMovesAllowed = allowed;
    stepLimit = limit;
    hitMoveLimit = false;
    placeBlocked(0);
    return steps < stepLimit;
  }

  /** Gives the blocked scenes a day, one after another, then makes room where a day is too full. */
  function placeBlocked(position) {
    if (steps >= stepLimit || !beatable(position)) return;
    if (position === queue.length) {
      makeRoom();
      return;
    }

    const i = queue[position];
    const scene = scenes[i];
    for (const day of bestDaysFirst(scene)) {
      if (!couldFit(scene.minutes, day)) continue;
      if (scene.minutes > roomLeft) break; // moving scenes around never adds time to the week

      dayOf[i] = day;
      room[day] -= scene.minutes;
      roomLeft -= scene.minutes;
      positions += day;
      addToDay(scene, day);
      placeBlocked(position + 1);
      removeFromDay(scene, day);
      positions -= day;
      roomLeft += scene.minutes;
      room[day] += scene.minutes;
    }

    dayOf[i] = UNSCHEDULED;
    unscheduled += 1;
    placeBlocked(position + 1);
    unscheduled -= 1;
    dayOf[i] = UNDECIDED;
  }

  /** Whether a day has time for a scene, counting what this round lets us move off the day. */
  function couldFit(minutes, day) {
    if (minutes <= room[day]) return true;
    if (minutes > room[day] + movableMinutes[day]) return false;
    if (extraMovesAllowed > 0) return true;
    hitMoveLimit = true;
    return false;
  }

  /**
   * If a day is too full, some scene that started there has to leave, so try each one on each of
   * its other days. If no day is too full, the plan is complete: more moves would only be worse.
   */
  function makeRoom() {
    const day = room.findIndex((minutes) => minutes < 0);
    if (day === -1) {
      best = { unscheduled, extraMoves, locations, positions, dayOf: [...dayOf] };
      return;
    }

    const leavers = movable[day].filter((i) => !settled[i]);
    for (const i of leavers) {
      const scene = scenes[i];
      // From here on scene i is settled. The next leaver is tried with scene i staying, so
      // that the same pair of moves is not searched twice in a different order.
      settled[i] = true;
      for (const target of scene.options) {
        dayOf[i] = target;
        room[day] += scene.minutes;
        room[target] -= scene.minutes;
        positions += target;
        extraMoves += 1;
        removeFromDay(scene, day);
        addToDay(scene, target);
        if (steps < stepLimit && beatable(queue.length)) makeRoom();
        removeFromDay(scene, target);
        addToDay(scene, day);
        extraMoves -= 1;
        positions -= target;
        room[target] += scene.minutes;
        room[day] -= scene.minutes;
        dayOf[i] = day;
      }
    }
    for (const i of leavers) settled[i] = false;
  }

  /**
   * The bound: could the plan being built still end up better than the best one so far?
   * Every estimate is optimistic, so a "no" is always safe. Scenes in the queue from `position`
   * on have no day yet.
   */
  function beatable(position) {
    steps += 1;

    // 1. Unscheduled scenes: those so far, plus any that no longer fit anywhere.
    let leastUnscheduled = unscheduled;
    let leastPositions = positions;
    let newLocations = 0;
    seenMark += 1;
    for (let q = position; q < queue.length; q += 1) {
      const { minutes, options, location } = scenes[queue[q]];
      let earliest = UNSCHEDULED;
      let locationInUse = false;
      steps += options.length;
      for (const day of options) {
        if (!couldFit(minutes, day)) continue;
        if (earliest === UNSCHEDULED) earliest = day;
        if (scenesAt[day * locationCount + location] > 0) locationInUse = true;
      }
      if (earliest === UNSCHEDULED) {
        leastUnscheduled += 1;
      } else {
        leastPositions += earliest;
        // This scene brings its location to a new day. Count each location once, because
        // another scene at the same location could share that day.
        if (!locationInUse && locationSeen[location] !== seenMark) {
          locationSeen[location] = seenMark;
          newLocations += 1;
        }
      }
    }
    if (leastUnscheduled > best.unscheduled) return false;

    // 2. Moves: extra moves so far, plus the fewest that could bring each day under the limit.
    let leastExtraMoves = extraMoves;
    if (extraMovesAllowed > 0) {
      steps += dayCount;
      for (let day = 0; day < dayCount; day += 1) {
        if (room[day] < 0) leastExtraMoves += fewestLeavers(day);
      }
    }
    if (leastExtraMoves === Infinity) return false;
    if (leastUnscheduled === best.unscheduled && leastExtraMoves > best.extraMoves) return false;
    if (leastExtraMoves > extraMovesAllowed) {
      hitMoveLimit = true;
      return false;
    }
    if (leastUnscheduled < best.unscheduled || leastExtraMoves < best.extraMoves) return true;

    // From here the plan can at best equal the best one on 1 and 2, which fixes how many extra
    // moves are left. It also means that every scene that still fits somewhere must be placed.
    const extraMovesLeft = best.extraMoves - extraMoves;

    // 3. Locations: an extra move can take at most one location off a day.
    const leastLocations = locations + newLocations - extraMovesLeft;
    if (leastLocations !== best.locations) return leastLocations < best.locations;

    // 4. Earliest days, then the lowest scene number.
    if (leastPositions !== best.positions) return leastPositions < best.positions;
    return couldWinTie(extraMovesLeft);
  }

  /** Compares day by day in scene order. Stops at the first scene that could still change. */
  function couldWinTie(extraMovesLeft) {
    for (let i = 0; i < scenes.length; i += 1) {
      if (dayOf[i] === UNDECIDED || (!settled[i] && extraMovesLeft > 0)) return true;
      if (dayOf[i] !== best.dayOf[i]) return dayOf[i] < best.dayOf[i];
    }
    return false; // the same plan
  }

  /** The fewest scenes that must leave a day that is too full, taking the longest first. */
  function fewestLeavers(day) {
    let excess = -room[day];
    let count = 0;
    for (const i of movable[day]) {
      if (settled[i]) continue;
      excess -= scenes[i].minutes;
      count += 1;
      if (excess <= 0) return count;
    }
    return Infinity;
  }

  /**
   * Days that already use the scene's location come first, because finding good plans early lets
   * the bound rule out more. When the search finishes, this order does not affect the result.
   */
  function bestDaysFirst({ options, location }) {
    const inUse = (day) => scenesAt[day * locationCount + location] > 0;
    return [...options.filter(inUse), ...options.filter((day) => !inUse(day))];
  }

  function addToDay({ location }, day) {
    const pair = day * locationCount + location;
    if (scenesAt[pair] === 0) locations += 1;
    scenesAt[pair] += 1;
  }

  function removeFromDay({ location }, day) {
    const pair = day * locationCount + location;
    scenesAt[pair] -= 1;
    if (scenesAt[pair] === 0) locations -= 1;
  }

  /** A quick valid plan to beat: each blocked scene takes the first day with enough time. */
  function firstFitPlan() {
    const free = [...startingRoom];
    const plan = { unscheduled: 0, extraMoves: 0, locations: 0, positions: 0, dayOf: [...dayOf] };
    for (const i of allBlocked) {
      const day = scenes[i].options.find((d) => scenes[i].minutes <= free[d]);
      if (day === undefined) {
        plan.unscheduled += 1;
        plan.dayOf[i] = UNSCHEDULED;
      } else {
        plan.positions += day;
        plan.dayOf[i] = day;
        free[day] -= scenes[i].minutes;
      }
    }
    const pairs = plan.dayOf.flatMap((day, i) =>
      (day === UNSCHEDULED ? [] : [day * locationCount + scenes[i].location]));
    plan.locations = new Set(pairs).size;
    return plan;
  }
}

/** How many of these scenes fit in the total time left, if the split into days did not matter. */
function mostThatFit(minutesList, totalRoom) {
  let left = totalRoom;
  let count = 0;
  for (const minutes of [...minutesList].sort((a, b) => a - b)) {
    left -= minutes;
    if (left < 0) break;
    count += 1;
  }
  return count;
}
