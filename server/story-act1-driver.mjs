const MISSION_RESULT = '({ outcome: storyEnds.at(-1).outcome, reward: storyEnds.at(-1).reward, reasonKey: storyEnds.at(-1).reasonKey, done: storyEnds.at(-1).done })';

export function openPhoneOffer(sim, missionId, maxTicks = 5) {
  const place = sim.run(`STORY_MISSIONS.find(mission => mission.id === ${missionId}).trigger.place`);
  sim.run(`putPlayerAtPlace('${place}')`);
  for (let spent = 0; spent < maxTicks && !sim.run('storyOffer !== null'); spent++) sim.tick(1);
  return sim.run('storyOffer !== null');
}

export function acceptOpenOffer(sim) {
  sim.run('acceptStoryOffer()');
  return sim.run('isStoryActive()');
}

const FIRE_DRIVERS = `
  var driveAim = { x: 0, y: 0 };
  function mouseWX() { return driveAim.x; }
  function mouseWY() { return driveAim.y; }
  function sprayNearestFire(engine) {
    const fire = storyMissionTarget();
    if (!fire) return;
    engine.x = fire.x - 90; engine.y = fire.y; engine.speed = 0; engine.angle = 0;
    player.x = engine.x; player.y = engine.y; player.health = 100;
    driveAim = { x: fire.x, y: fire.y };
    mDownL = true;
  }
  function driveStopCar() {
    mDownL = false;
    const car = storyFleeingCar();
    if (!car) return;
    if (player.car) { player.car.driver = null; player.car.role = 'parked'; player.car = null; }
    if (!getawayDisabled(car)) damageCar(car, car.health - car.getawayFullHealth * 0.3, 0);
    car.speed = 0;
    player.x = car.x + 30; player.y = car.y; player.health = 100;
    dragOutGetawayDriver();
  }
`;

const DRIVE_STEP = `(function () {
  const step = storyMission.step;
  const car = step.vehicle ? storyVehicle(step.vehicle) : null;
  if (step.type === 'tail') {
    const followed = storyVehicle(step.target);
    player.x = followed.x + 300; player.y = followed.y; player.health = 100;
    return;
  }
  if (step.type === 'stopCar') return driveStopCar();
  if (car && player.car !== car) seatTestPlayerIn(car);
  if (step.type === 'extinguish') return sprayNearestFire(car);
  if (step.type === 'loseCops') { wanted = 0; wantedHeat = 0; }
  const target = storyMissionTarget();
  if (!target) return;
  player.x = target.x; player.y = target.y;
  if (!player.car) return;
  player.car.x = target.x; player.car.y = target.y; player.car.speed = 0;
  player.health = 100;
})()`;

export function playStoryToEnd(sim, { maxTicks = 3000, driveStep = () => false } = {}) {
  sim.run(FIRE_DRIVERS);
  for (let spent = 0; spent < maxTicks && sim.run('isStoryActive()'); spent++) {
    if (!driveStep(sim)) sim.run(DRIVE_STEP);
    sim.tick(1);
  }
  if (sim.run('isStoryActive()') || sim.run('storyEnds.length') === 0) return null;
  return sim.run(MISSION_RESULT);
}

export function playPhoneMission(sim, missionId) {
  if (!openPhoneOffer(sim, missionId) || !acceptOpenOffer(sim)) return null;
  return playStoryToEnd(sim);
}

export const openPersonOffer = openPhoneOffer;
export const playPersonMission = playPhoneMission;

export function openCarOffer(sim, missionId, maxTicks = 5) {
  const place = sim.run(`STORY_MISSIONS.find(mission => mission.id === ${missionId}).trigger.place`);
  sim.run(`putPlayerAtPlace('${place}', -300)`);
  sim.tick(1);
  sim.run(`putPlayerAtPlace('${place}', 10)`);
  const hasCar = sim.run('cars.some(car => car.storyOwned)');
  if (!hasCar) return false;
  sim.run("seatTestPlayerIn(cars.find(car => car.storyOwned)); gameEvents.emit('vehicle:enter', { vehicleKind: 'car' })");
  return sim.run('storyOffer !== null');
}

export function playCarMission(sim, missionId) {
  if (!openCarOffer(sim, missionId)) return null;
  sim.tick(300);
  if (!sim.run('isStoryActive()')) return null;
  return playStoryToEnd(sim);
}
