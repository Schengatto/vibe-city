function storyVehicleIsLost(car) {
  return !!car.exploded || !cars.includes(car);
}

function storyNamesVehicle(step, key) {
  return step.vehicle === key || step.target === key;
}

function storyVehicleStillNeeded(mission, key) {
  return mission.def.steps.slice(mission.stepIndex).some(step => storyNamesVehicle(step, key));
}

function storyNeededVehicleLost(mission) {
  return Object.keys(mission.vehicles)
    .some(key => storyVehicleIsLost(mission.vehicles[key]) && storyVehicleStillNeeded(mission, key));
}

function storyDamageExceeded(mission) {
  const { step } = mission;
  const car = step.maxDamage && step.vehicle ? mission.vehicles[step.vehicle] : null;
  if (!car) return false;
  if (mission.damageBase === null) mission.damageBase = car.health;
  return (mission.damageBase - car.health) / CAR_STANDARD_HEALTH > step.maxDamage;
}

function storyFailureKey(mission) {
  if (downT > 0) return 'story.fail.down';
  if (storyNeededVehicleLost(mission)) return 'story.fail.vehicle';
  if (storyDamageExceeded(mission)) return 'story.fail.damage';
  if (storyHitsExceeded(mission)) return 'story.fail.hits';
  if (storyCargoSpoiled(mission)) return 'story.fail.cargo';
  if (mission.step.failWanted && wanted > 0) return 'story.fail.wanted';
  if (mission.deadlineFrame !== null && matchElapsedFrames >= mission.deadlineFrame) return 'story.fail.time';
  return null;
}
