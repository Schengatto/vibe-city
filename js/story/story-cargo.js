const STORY_HIT_COOLDOWN_TICKS = 45;
const STORY_HIT_LINE_TICKS = 120;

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

function storyVehicleImpact(car, impact) {
  if (storyImpactConcernsStep(car)) storyCountHit(storyMission, impact);
}

function storyHitsExceeded({ step, hitCount }) {
  return !!step.hits && hitCount > step.hits.allowed;
}

function storyLineWithHits(step, mission) {
  if (!step.hits) return t(step.line);
  if (step.hitLine && storyTicksSinceHit(mission) < STORY_HIT_LINE_TICKS) return t(step.hitLine);
  return `${t(step.line)}. ${t('story.hits', { count: mission.hitCount, allowed: step.hits.allowed })}`;
}
