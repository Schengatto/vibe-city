const STORY_TAIL_NEAR_DISTANCE = 180;
const STORY_TAIL_FAR_DISTANCE = 900;
const STORY_TAIL_RISE_SIXTIETHS = 25;
const STORY_TAIL_FALL_SIXTIETHS = 10;
const STORY_TAIL_LOST_TICKS = 360;
const STORY_TAIL_SPOTTED_PERCENT = 100;

function storyTailStep(state, distance) {
  let sixtieths = Math.round(state.suspicion * 60);
  if (distance < STORY_TAIL_NEAR_DISTANCE) sixtieths += STORY_TAIL_RISE_SIXTIETHS;
  else if (distance <= STORY_TAIL_FAR_DISTANCE) sixtieths = Math.max(0, sixtieths - STORY_TAIL_FALL_SIXTIETHS);
  const farTicks = distance > STORY_TAIL_FAR_DISTANCE ? state.farTicks + 1 : 0;
  const suspicion = sixtieths / 60;
  return { suspicion, farTicks, lost: farTicks >= STORY_TAIL_LOST_TICKS, spotted: suspicion >= STORY_TAIL_SPOTTED_PERCENT };
}

function storyTailBlockedKey(car) {
  if (car.playerHitFrame !== undefined) return 'story.fail.touched';
  return getawayDisabled(car) ? 'story.fail.vehicle' : null;
}

function storyTailSuspicionKey(tail) {
  if (tail.lost) return 'story.fail.lost';
  return tail.spotted ? 'story.fail.spotted' : null;
}

registerStoryStep('tail', {
  start(step, mission) {
    const car = storyVehicle(step.target);
    mission.stepState.tail = { suspicion: 0, farTicks: 0 };
    if (!car) return;
    delete car.playerHitFrame;
    const goal = storyPlace(step.place);
    putStoryCarOnRoad(car, storyRouteTo(goal.x, goal.y), 'follow');
  },
  tick(step, mission) {
    const car = storyVehicle(step.target);
    if (!car) return { failKey: 'story.fail.vehicle' };
    const blockedKey = storyTailBlockedKey(car);
    if (blockedKey) return { failKey: blockedKey };
    if (car.role === 'parked') return { done: true };
    const tail = storyTailStep(mission.stepState.tail, dist(player.x, player.y, car.x, car.y));
    mission.stepState.tail = tail;
    const failKey = storyTailSuspicionKey(tail);
    return failKey ? { failKey } : null;
  },
  target: step => storyVehicle(step.target),
  line: (step, mission) => `${t(step.line)} · ${Math.floor(mission.stepState.tail.suspicion)}%`,
});
