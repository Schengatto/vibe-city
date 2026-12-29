const STORY_HIT_COOLDOWN_TICKS = 45;
const STORY_HIT_LINE_TICKS = 120;
const STORY_FULL_CARGO_PERCENT = 100;
const STORY_CARGO_CLASS = 'normal';
const STORY_CARGO_LEVEL = 1;

function storyResetHits(mission) {
  mission.hitCount = 0;
  mission.lastHitFrame = null;
}

function storyTicksSinceHit(mission) {
  return mission.lastHitFrame === null ? Infinity : matchElapsedFrames - mission.lastHitFrame;
}

function storyImpactConcernsStep(car) {
  if (!storyMission || !car || car !== player.car) return false;
  const { vehicle } = storyMission.step;
  return !vehicle || car === storyVehicle(vehicle);
}

function storyCountHit(mission, impact) {
  const { hits } = mission.step;
  if (!hits || impact < hits.impact || storyTicksSinceHit(mission) < STORY_HIT_COOLDOWN_TICKS) return;
  mission.hitCount++;
  mission.lastHitFrame = matchElapsedFrames;
}

function storyCargoPercent({ stepState }) {
  return stepState.cargoPercent ?? STORY_FULL_CARGO_PERCENT;
}

function storyLoseCargo(mission, impact) {
  if (!mission.step.cargo) return;
  const loss = freightImpactLoss(STORY_CARGO_CLASS, impact, STORY_CARGO_LEVEL);
  mission.stepState.cargoPercent = Math.max(0, storyCargoPercent(mission) - loss);
}

function storyVehicleImpact(car, impact) {
  if (!storyImpactConcernsStep(car)) return;
  storyCountHit(storyMission, impact);
  storyLoseCargo(storyMission, impact);
  storyCheckCoverImpact(storyMission, impact);
}

function storyHitsExceeded({ step, hitCount }) {
  return !!step.hits && hitCount > step.hits.allowed;
}

function storyCargoSpoiled(mission) {
  return !!mission.step.cargo && storyCargoPercent(mission) < mission.step.cargo;
}

function storyLineWithLimits(step, mission) {
  if (step.cargo) return `${t(step.line)}. ${t('story.cargo', { percent: Math.floor(storyCargoPercent(mission)) })}`;
  if (!step.hits?.allowed) return t(step.line);
  if (step.hitLine && storyTicksSinceHit(mission) < STORY_HIT_LINE_TICKS) return t(step.hitLine);
  return `${t(step.line)}. ${t('story.hits', { count: mission.hitCount, allowed: step.hits.allowed })}`;
}
