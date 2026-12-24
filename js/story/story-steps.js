const STORY_FOOT_RADIUS = 40;
const STORY_VEHICLE_RADIUS = 150;
const STORY_STOP_SPEED = 1;
const STORY_SAY_HOLD_TICKS = 120;
const STORY_TICKS_PER_SECOND = 60;

function storySpeechTicks(step) {
  const typingMs = typeof showStorySpeech === 'function' ? showStorySpeech(step.who, t(step.text)) : 0;
  return Math.ceil(typingMs / 1000 * STORY_TICKS_PER_SECOND) + STORY_SAY_HOLD_TICKS;
}

registerStoryStep('say', {
  start(step, mission) {
    mission.stepState.endFrame = matchElapsedFrames + storySpeechTicks(step);
  },
  tick: (step, mission) => matchElapsedFrames >= mission.stepState.endFrame ? { done: true } : null,
  stop() {
    if (typeof hideStoryPanel === 'function') hideStoryPanel();
  },
});

function storyReachRadius(step) {
  if (step.radius) return step.radius;
  return step.onFoot ? STORY_FOOT_RADIUS : STORY_VEHICLE_RADIUS;
}

function storyReachMissing(step) {
  const car = player.car;
  if (step.vehicle && car !== storyVehicle(step.vehicle)) return 'vehicle';
  if (step.onFoot && car) return 'foot';
  if (step.notWanted && wanted > 0) return 'calm';
  if (car && !step.rolling && Math.abs(car.speed) >= STORY_STOP_SPEED) return 'stop';
  return null;
}

registerStoryStep('reach', {
  tick(step, mission) {
    const place = storyPlace(step.place);
    mission.stepState.needKey = null;
    if (dist(player.x, player.y, place.x, place.y) >= storyReachRadius(step)) return null;
    const missing = storyReachMissing(step);
    if (missing) mission.stepState.needKey = 'story.need.' + missing;
    return missing ? null : { done: true };
  },
  target: step => storyPlace(step.place),
  line: (step, mission) => t(mission.stepState.needKey || step.line),
});

registerStoryStep('board', {
  tick(step) {
    const car = storyVehicle(step.vehicle) || spawnStoryVehicle(step.vehicle, step.place);
    if (!car || player.car !== car) return null;
    if (step.stars) raiseStoryWanted(step.stars);
    return { done: true };
  },
  target: step => storyVehicle(step.vehicle) || storyPlace(step.place),
});

registerStoryStep('loseCops', {
  start(step) {
    if (step.stars) raiseStoryWanted(step.stars);
  },
  tick: () => wanted === 0 ? { done: true } : null,
});
