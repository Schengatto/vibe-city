const STORY_FLEEING_FIRE_COOLDOWN_MIN = 50;
const STORY_FLEEING_FIRE_COOLDOWN_MAX = 90;
const STORY_FLEEING_LOST_DISTANCE = 2200;
const STORY_FLEEING_LOST_TICKS = 600;
const STORY_ARMORED_HEALTH = 150;
const STORY_ARMORED_COLOR = '#8a8f9a';

function storyExtinguishRemaining(mission) {
  const remaining = mission.actors.fires.filter(fire => fire.hp > 0);
  mission.actors.fires.filter(fire => fire.hp <= 0).forEach(removeStoryFire);
  mission.actors.fires = remaining;
  return remaining;
}

function storyNearestFire(fires) {
  let nearest = null, nearestDistance = Infinity;
  for (const fire of fires) {
    const distance = dist(player.x, player.y, fire.x, fire.y);
    if (distance < nearestDistance) { nearest = fire; nearestDistance = distance; }
  }
  return nearest;
}

registerStoryStep('extinguish', {
  tick: (step, mission) => storyExtinguishRemaining(mission).length === 0 ? { done: true } : null,
  target(step, mission) {
    if (storyVehicleMissing(step)) return storyVehicle(step.vehicle);
    return storyNearestFire(mission.actors.fires);
  },
  line: step => t(storyVehicleMissing(step) ? 'story.need.vehicle' : step.line),
});

function storyFleeingCar() {
  return storyMission && storyMission.stepState ? storyMission.stepState.fleeingCar || null : null;
}

function armorStoryCar(car) {
  Object.assign(car, {
    storyArmored: true, livery: 'armored', color: STORY_ARMORED_COLOR, isTaxi: false,
    health: STORY_ARMORED_HEALTH, getawayFullHealth: STORY_ARMORED_HEALTH,
  });
}

function storySpawnFleeingCar(mission, step) {
  const place = storyPlace(step.from);
  const rules = { fireCdMin: STORY_FLEEING_FIRE_COOLDOWN_MIN, fireCdMax: STORY_FLEEING_FIRE_COOLDOWN_MAX };
  const car = spawnGetawayCar(place.x, place.y, rules, true);
  if (!car) return;
  if (step.armored) armorStoryCar(car);
  mission.stepState.fleeingCar = storyTrack('cars', car);
}

registerStoryStep('stopCar', {
  start(step, mission) {
    mission.stepState.fleeingCar = null;
    mission.stepState.lostTicks = 0;
    storySpawnFleeingCar(mission, step);
  },
  tick(step, mission) {
    const car = mission.stepState.fleeingCar;
    if (!car) { storySpawnFleeingCar(mission, step); return null; }
    if (getawayWrecked(car) || car.role !== 'getaway') return { done: true };
    const far = dist(player.x, player.y, car.x, car.y) > STORY_FLEEING_LOST_DISTANCE;
    mission.stepState.lostTicks = far ? mission.stepState.lostTicks + 1 : 0;
    return mission.stepState.lostTicks >= STORY_FLEEING_LOST_TICKS ? { failKey: 'story.fail.lost' } : null;
  },
  target: (step, mission) => mission.stepState.fleeingCar || null,
});
