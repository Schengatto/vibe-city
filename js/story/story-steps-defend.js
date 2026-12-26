const STORY_DEFEND_FULL_STRENGTH = 100;
const STORY_DEFEND_CAR_LEASH = 400;
const STORY_DEFEND_WAVE_PAUSE_TICKS = 120;
const STORY_ATTACKER_RING_RADII = [420, 460, 500];
const STORY_ATTACKER_SPOT_GAP = 40;
const STORY_ATTACKER_APPROACH_TICKS = 300;
const STORY_ATTACKER_SPEED = 2.15;
const STORY_ATTACKER_STAND_DISTANCE = 90;
const STORY_ATTACKER_DAMAGE_DISTANCE = 110;
const STORY_ATTACKER_DAMAGE_PER_SECOND = 1.5;
const STORY_ATTACKER_REACH_TICKS = 1200;
const STORY_ATTACKER_PANIC_TICKS = 60;
const STORY_CONFRONT_DISTANCE = 60;
const STORY_CONFRONT_TICKS = 45;

function storyStrengthAfterDamageTick(strength) {
  const ticksPerPoint = STORY_TICKS_PER_SECOND / STORY_ATTACKER_DAMAGE_PER_SECOND;
  return Math.max(0, Math.round(strength * ticksPerPoint - 1) / ticksPerPoint);
}

function walkStoryAttacker(attacker, car) {
  const angle = datan2(car.y - attacker.y, car.x - attacker.x);
  attacker.facing = angle;
  if (dist(attacker.x, attacker.y, car.x, car.y) <= STORY_ATTACKER_STAND_DISTANCE) {
    attacker.speed = 0; attacker.walk = 0;
    return;
  }
  attacker.speed = STORY_ATTACKER_SPEED;
  moveBox(attacker, dcos(angle) * attacker.speed, dsin(angle) * attacker.speed, attacker.r, attacker.r);
  attacker.walk += 0.25;
}

function wearStoryDefendedCar(attacker, car) {
  if (dist(attacker.x, attacker.y, car.x, car.y) > STORY_ATTACKER_DAMAGE_DISTANCE) return;
  const { stepState } = storyMission;
  attacker.storyAssault.awayFromCarSince = matchElapsedFrames;
  stepState.strength = storyStrengthAfterDamageTick(stepState.strength);
}

function updateStoryAttacker(attacker) {
  const car = storyMission && storyVehicle(storyMission.step.target);
  if (!car || attacker.panic > 0) return;
  walkStoryAttacker(attacker, car);
  wearStoryDefendedCar(attacker, car);
  if (attacker.armed && dist(attacker.x, attacker.y, player.x, player.y) < CROOK_FIRE_RANGE) aimCrookAt(attacker, player);
}

function storyAttackerIsDown(attacker) {
  return !!attacker.dead || !!attacker.ko || !peds.includes(attacker);
}

function storyAttackerBeaten(attacker, state = attacker.storyAssault) {
  if (storyAttackerIsDown(attacker) || attacker.panic > 0 || state.confrontTicks >= STORY_CONFRONT_TICKS) return true;
  return matchElapsedFrames - state.awayFromCarSince >= STORY_ATTACKER_REACH_TICKS;
}

function storyConfrontAttacker({ x, y, storyAssault }) {
  const near = dist(player.x, player.y, x, y) <= STORY_CONFRONT_DISTANCE;
  storyAssault.confrontTicks = near ? storyAssault.confrontTicks + 1 : 0;
}

function storyScareAttacker(attacker) {
  releaseStoryActorNow('people', attacker);
  const angle = datan2(attacker.y - player.y, attacker.x - player.x);
  attacker.dir = { x: dcos(angle), y: dsin(angle) };
  attacker.panic = STORY_ATTACKER_PANIC_TICKS; attacker.thinkCd = 20;
  pedSay(attacker, SAY_PANIC, '#c22822', true);
}

function storyRemoveBeatenAttackers(state) {
  state.attackers.forEach(storyConfrontAttacker);
  const beaten = state.attackers.filter(attacker => storyAttackerBeaten(attacker));
  state.attackers = state.attackers.filter(attacker => !beaten.includes(attacker));
  beaten.filter(attacker => !storyAttackerIsDown(attacker)).forEach(storyScareAttacker);
}

function spawnStoryAttacker(spot) {
  const attacker = makeCrook(spot.x, spot.y, STORY_GUNMAN_RULES, true);
  attacker.storyAssault = { awayFromCarSince: matchElapsedFrames, confrontTicks: 0 };
  peds.push(attacker);
  return storyTrack('people', attacker);
}

function storyApproachIsOpen(spot, car) {
  const walker = { x: spot.x, y: spot.y, r: STORY_GUNMAN_BODY_RADIUS, walk: 0 };
  for (let tick = 0; tick < STORY_ATTACKER_APPROACH_TICKS; tick++) {
    const { x, y } = walker;
    walkStoryAttacker(walker, car);
    if (dist(walker.x, walker.y, car.x, car.y) <= STORY_ATTACKER_DAMAGE_DISTANCE) return true;
    if (dist(walker.x, walker.y, x, y) < STORY_GUNMAN_BLOCKED_STEP) return false;
  }
  return false;
}

function freeStoryAttackerSpots(state, car) {
  return storyRingSpots(car.x, car.y, STORY_ATTACKER_RING_RADII).filter(spot => storyGunmanSpotFree(spot)
    && state.attackers.every(attacker => dist(attacker.x, attacker.y, spot.x, spot.y) >= STORY_ATTACKER_SPOT_GAP));
}

function pickStoryAttackerSpots(state, car) {
  const open = [], blocked = [];
  for (const spot of freeStoryAttackerSpots(state, car)) {
    if (open.length === state.missingAttackers) break;
    (storyApproachIsOpen(spot, car) ? open : blocked).push(spot);
  }
  return [...open, ...blocked].slice(0, state.missingAttackers);
}

function spawnMissingStoryAttackers(state, car) {
  if (state.missingAttackers === 0) return;
  const created = pickStoryAttackerSpots(state, car).map(spawnStoryAttacker);
  state.attackers.push(...created);
  state.missingAttackers -= created.length;
}

function storyStartDueWave(step, state) {
  if (state.nextWaveFrame === null || matchElapsedFrames < state.nextWaveFrame) return;
  state.missingAttackers = step.waves[state.wavesStarted];
  state.wavesStarted++;
  state.nextWaveFrame = null;
}

function storyWaveIsBeaten(state) {
  return state.nextWaveFrame === null && state.missingAttackers === 0 && state.attackers.length === 0;
}

function storyTickWaves(step, state, car) {
  storyRemoveBeatenAttackers(state);
  storyStartDueWave(step, state);
  spawnMissingStoryAttackers(state, car);
  if (!storyWaveIsBeaten(state)) return null;
  if (state.wavesStarted === step.waves.length) return { done: true };
  state.nextWaveFrame = matchElapsedFrames + STORY_DEFEND_WAVE_PAUSE_TICKS;
  return null;
}

function nearestStoryAttacker({ attackers }) {
  const distanceToPlayer = attacker => dist(player.x, player.y, attacker.x, attacker.y);
  return attackers.reduce((nearest, attacker) =>
    !nearest || distanceToPlayer(attacker) < distanceToPlayer(nearest) ? attacker : nearest, null);
}

registerStoryStep('defend', {
  start(step, { stepState }) {
    stepState.pendingProps.push(() => spawnStoryVehicle(step.target, step.place));
    Object.assign(stepState, {
      strength: STORY_DEFEND_FULL_STRENGTH, attackers: [], missingAttackers: 0, wavesStarted: 0, nextWaveFrame: matchElapsedFrames,
    });
  },
  tick(step, { stepState }) {
    const car = storyVehicle(step.target);
    stepState.needKey = car ? null : 'story.need.clearSpot';
    if (!car) return null;
    const place = storyPlace(step.place);
    if (dist(car.x, car.y, place.x, place.y) > STORY_DEFEND_CAR_LEASH) return { failKey: 'story.fail.vehicle' };
    if (stepState.strength <= 0) return { failKey: 'story.fail.defend' };
    return storyTickWaves(step, stepState, car);
  },
  target: (step, { stepState }) => nearestStoryAttacker(stepState) || storyVehicle(step.target) || storyPlace(step.place),
  line: (step, { stepState }) => stepState.needKey ? t(stepState.needKey) : `${t(step.line)}. ${t('story.defend', {
    wave: Math.max(1, stepState.wavesStarted), waves: step.waves.length, strength: Math.ceil(stepState.strength),
  })}`,
});
