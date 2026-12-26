const STORY_BLOCKADE_HALF_WIDTH = 92;
const STORY_BLOCKADE_HALF_HEIGHT = 60;
const STORY_BLOCKADE_OPEN_GAP = 24;
const STORY_BLOCKADE_STILL_SPEED = 0.3;
const STORY_BLOCKADE_HOLD_RANGE = 600;
const STORY_BLOCKADE_HUNTER_CONTACT = 60;
const STORY_BLOCKADE_HUNTER_LEAVE_TICKS = 60;

function storyRoadIsClosed(parkedCars, centreX, halfWidth, gap) {
  const roadEnd = centreX + halfWidth;
  const spans = parkedCars.map(car => {
    const reach = carProj(car, 1, 0);
    return { start: car.x - reach, end: car.x + reach };
  }).sort((first, second) => first.start - second.start);
  let coveredTo = centreX - halfWidth;
  for (const { start, end } of spans) {
    if (Math.min(start, roadEnd) - coveredTo >= gap) return false;
    coveredTo = Math.max(coveredTo, end);
  }
  return roadEnd - coveredTo < gap;
}

function isStoryCarLeftInZone(car, zone) {
  return car.role === 'parked' && !car.driver && !car.exploded && !car.isBike
    && Math.abs(car.x - zone.x) < STORY_BLOCKADE_HALF_WIDTH && Math.abs(car.y - zone.y) < STORY_BLOCKADE_HALF_HEIGHT;
}

function raiseStoryBlocker(car) {
  if (!car.storyOwned) storyTrack('cars', car);
  car.storyBlocker = true;
}

const storyBlockersOf = mission => mission.actors.cars.filter(car => car.storyBlocker);

function updateStoryBlockers(mission, leftCars) {
  const { driven } = mission.stepState;
  storyBlockersOf(mission).filter(car => !leftCars.includes(car))
    .forEach(car => releaseStoryActorNow('cars', car));
  leftCars.filter(car => !car.storyBlocker && driven.has(car) && Math.abs(car.speed) < STORY_BLOCKADE_STILL_SPEED)
    .forEach(raiseStoryBlocker);
  const blockers = storyBlockersOf(mission);
  peds.filter(person => blockers.includes(person.stolenCar)).forEach(calmOwnerDown);
  return blockers;
}

function storyBlockadeStatus(step, place, blockerCount, leftCars) {
  if (blockerCount < step.vehicles) return 'cars';
  if (!storyRoadIsClosed(leftCars, place.x, HALF_ROAD, STORY_BLOCKADE_OPEN_GAP)) return 'gap';
  return dist(player.x, player.y, place.x, place.y) > STORY_BLOCKADE_HOLD_RANGE ? 'back' : 'hold';
}

function dismissStoryBlockadeHunters({ hunterCars, contactFrames }, blockers) {
  hunterCars.filter(hunter => hunter.storyOwned && hunter.role === 'getaway').forEach(hunter => {
    const touches = blockers.some(car => dist(car.x, car.y, hunter.x, hunter.y) < STORY_BLOCKADE_HUNTER_CONTACT);
    if (touches && !contactFrames.has(hunter)) contactFrames.set(hunter, matchElapsedFrames);
    if (!contactFrames.has(hunter)) return;
    if (matchElapsedFrames - contactFrames.get(hunter) >= STORY_BLOCKADE_HUNTER_LEAVE_TICKS) releaseStoryActorNow('cars', hunter);
  });
}

registerStoryStep('blockade', {
  start(step, { stepState }) {
    Object.assign(stepState, {
      driven: new Set(), heldTicks: 0, blockerCount: 0, status: 'cars',
      hunterCars: [], hunterNextTry: matchElapsedFrames, contactFrames: new Map(),
    });
  },
  tick(step, mission) {
    const state = mission.stepState;
    const place = storyPlace(step.place);
    if (player.car && !player.car.isBike) state.driven.add(player.car);
    const leftCars = cars.filter(car => isStoryCarLeftInZone(car, place));
    const blockers = updateStoryBlockers(mission, leftCars);
    state.blockerCount = blockers.length;
    state.status = storyBlockadeStatus(step, place, blockers.length, leftCars);
    if (state.status === 'hold') state.heldTicks++;
    if (state.heldTicks >= step.ticks) return { done: true };
    if (state.heldTicks > 0) storyTickHunters(step, state);
    dismissStoryBlockadeHunters(state, blockers);
    return null;
  },
  stop(step, mission) {
    mission.stepState.hunterCars.splice(0).filter(car => car.storyOwned).forEach(car => releaseStoryActorNow('cars', car));
    storyBlockersOf(mission).forEach(car => releaseStoryActorNow('cars', car));
  },
  target: step => storyPlace(step.place),
  line: (step, { stepState }) => {
    if (stepState.status === 'cars') {
      return `${t(step.line)}. ${t('story.blockade.cars', { count: stepState.blockerCount, total: step.vehicles })}`;
    }
    const time = storyClockText(matchElapsedFrames + step.ticks - stepState.heldTicks);
    return t(`story.blockade.${stepState.status}`, { time });
  },
});
