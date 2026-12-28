const STORY_FOOT_RADIUS = 40;
const STORY_VEHICLE_RADIUS = 150;
const STORY_STOP_SPEED = 1;
const STORY_GARAGE_RADIUS = 60;
const STORY_SAY_HOLD_TICKS = 120;
const STORY_TICKS_PER_SECOND = 60;

function storySpeechTicks(step) {
  const typingMs = typeof showStorySpeech === 'function' ? showStorySpeech(step.who, t(step.text)) : 0;
  return Math.ceil(typingMs / 1000 * STORY_TICKS_PER_SECOND) + STORY_SAY_HOLD_TICKS;
}

const storyNeedLine = (step, mission) => t(mission.stepState.needKey || step.line);

registerStoryStep('say', {
  start(step, mission) {
    mission.stepState.endFrame = matchElapsedFrames + storySpeechTicks(step);
  },
  tick(step, mission) {
    if (matchElapsedFrames < mission.stepState.endFrame) return null;
    mission.stepState.needKey = mission.stepState.pendingProps.length > 0 ? 'story.need.clearSpot' : null;
    return { done: true };
  },
  stop() {
    if (typeof hideStoryPanel === 'function') hideStoryPanel();
  },
  line: storyNeedLine,
});

function storyClockText(endFrame) {
  const seconds = Math.max(0, Math.ceil((endFrame - matchElapsedFrames) / STORY_TICKS_PER_SECOND));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function storyReachRadius(step) {
  if (step.radius) return step.radius;
  return player.car ? STORY_VEHICLE_RADIUS : STORY_FOOT_RADIUS;
}

function storyVehicleMissing(step) {
  const car = player.car;
  return step.vehicle && (!car || car !== storyVehicle(step.vehicle)) ? 'vehicle' : null;
}

function storyReachMissing(step) {
  const car = player.car;
  const vehicleMissing = storyVehicleMissing(step);
  if (vehicleMissing) return vehicleMissing;
  if (step.anyCar && (!car || car.isBike)) return 'anyCar';
  if (step.onFoot && car) return 'foot';
  if (step.notWanted && wanted > 0) return 'calm';
  if (car && !step.rolling && Math.abs(car.speed) >= STORY_STOP_SPEED) return 'stop';
  return null;
}

function storyReachArrived(step, mission, radius) {
  const place = storyPlace(step.place);
  mission.stepState.needKey = null;
  if (dist(player.x, player.y, place.x, place.y) >= radius) return false;
  const missing = storyReachMissing(step);
  if (missing) mission.stepState.needKey = 'story.need.' + missing;
  return !missing;
}

function storyReachUpkeep(step) {
  if (step.holdStars) storyHoldStars(step.holdStars);
  if (step.trail) storyTrailTick(storyVehicle(step.vehicle));
}

const storyReachHandler = {
  start(step) {
    if (step.holdStars) raiseStoryWanted(step.holdStars);
  },
  tick(step, mission) {
    storyReachUpkeep(step);
    return storyReachArrived(step, mission, storyReachRadius(step)) ? { done: true } : null;
  },
  stop(step, mission) {
    if (step.holdStars) storyClearGiftedWanted(mission);
  },
  target: step => storyPlace(step.place),
  line: (step, mission) => mission.stepState.needKey ? t(mission.stepState.needKey) : storyLineWithLimits(step, mission),
};

registerStoryStep('reach', storyReachHandler);

const hexColorChannels = hex => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));

function hexColorDistance(first, second) {
  const secondChannels = hexColorChannels(second);
  return Math.hypot(...hexColorChannels(first).map((value, index) => value - secondChannels[index]));
}

function storyResprayColor(car) {
  return CAR_COLORS.reduce((best, color) => hexColorDistance(color, car.color) > hexColorDistance(best, car.color) ? color : best);
}

registerStoryStep('respray', {
  tick(step, mission) {
    if (!storyReachArrived(step, mission, STORY_GARAGE_RADIUS) || !player.car) return null;
    resprayCar(player.car, storyResprayColor(player.car));
    return { done: true };
  },
  target: storyReachHandler.target,
  line: storyReachHandler.line,
});

registerStoryStep('board', {
  tick(step, mission) {
    const car = storyVehicle(step.vehicle) || spawnStoryVehicle(step.vehicle, step.place);
    const waitsForCalm = !!step.notWanted && wanted > 0;
    mission.stepState.needKey = waitsForCalm ? 'story.need.calm' : null;
    if (!car || player.car !== car || waitsForCalm) return null;
    storyResetHits(mission);
    releaseStoryDeliveredCars(mission);
    if (step.stars) raiseStoryWanted(step.stars);
    return { done: true };
  },
  target: step => storyVehicle(step.vehicle) || storyPlace(step.place),
  line: storyNeedLine,
});

registerStoryStep('loseCops', {
  start(step) {
    if (step.stars) raiseStoryWanted(step.stars);
  },
  tick(step, mission) {
    const missing = storyVehicleMissing(step);
    mission.stepState.needKey = missing ? 'story.need.' + missing : null;
    return !missing && wanted === 0 ? { done: true } : null;
  },
  line: storyNeedLine,
});
