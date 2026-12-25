import { createRuntimeSim } from './story-runtime-test-helpers.mjs';

export const FIRE_STEPS = [
  {
    type: 'reach', place: 'fireOne', vehicle: 'fireEngine', radius: 600, line: 'story.friendlyFire.line1',
    props: { fires: ['fireOne', 'fireTwo', 'fireThree'] },
  },
  { type: 'extinguish', vehicle: 'fireEngine', line: 'story.friendlyFire.line2' },
  { type: 'stopCar', from: 'sal', line: 'story.friendlyFire.line3' },
  { type: 'say', who: 'iris', text: 'story.friendlyFire.say4', line: 'story.friendlyFire.line4' },
];

const FIRE_SANDBOX_HELPERS = `
  var aimPoint = { x: 0, y: 0 };
  function mouseWX() { return aimPoint.x; }
  function mouseWY() { return aimPoint.y; }
  function engineNow() { const car = storyVehicle('fireEngine'); if (car) car.livery = 'fire'; return car; }
  function fleeingNow() { return storyMission ? storyMission.stepState.fleeingCar : null; }
  function stepType() { return storyMission ? storyMission.step.type : null; }
  function sprayFireFromEngine(fire, maxTicks) {
    const engine = engineNow();
    engine.x = fire.x - 90; engine.y = fire.y; engine.speed = 0; engine.angle = 0;
    player.x = engine.x; player.y = engine.y;
    aimPoint = { x: fire.x, y: fire.y };
    mDownL = true;
    for (let spent = 0; spent < maxTicks && fire.hp > 0; spent++) {
      engine.x = fire.x - 90; engine.y = fire.y; engine.speed = 0;
      update();
    }
    mDownL = false;
  }
  function putOutAllFires(maxTicks) {
    for (const fire of [...storyMission.actors.fires]) sprayFireFromEngine(fire, maxTicks);
    update();
  }
  function standBesideFleeingCar() {
    const car = fleeingNow();
    player.car = null; player.health = 100;
    player.x = car.x + 30; player.y = car.y;
  }
  function disableFleeingCar() {
    const car = fleeingNow();
    car.health = Math.floor(car.getawayFullHealth * 0.3);
  }
  function placePlayerAtDistanceFromFleeingCar(distance) {
    const car = fleeingNow();
    player.car = null; player.health = 100;
    player.x = car.x + distance; player.y = car.y;
  }
  function holdFleeingCarStill() {
    const car = fleeingNow();
    car.speed = 0;
  }
  function startPatrolAfterMission() {
    placePatrolCrew({ x: player.x, y: player.y }, { vehicle: 'armed', onFoot: 0, armedOnFoot: 0, fireCdMin: 60, fireCdMax: 90, level: 1 });
  }
  function ramFleeingCarOnce() {
    const car = fleeingNow(), engine = engineNow();
    const heading = car.angle;
    player.car = engine; engine.driver = 'player'; engine.role = 'player'; player.health = 100;
    engine.angle = heading + Math.PI; engine.x = car.x + dcos(heading) * 45; engine.y = car.y + dsin(heading) * 45;
    engine.speed = 6; player.x = engine.x; player.y = engine.y;
    for (let tickIndex = 0; tickIndex < 12 && !getawayDisabled(car); tickIndex++) {
      engine.speed = 6; player.health = 100;
      update();
    }
  }
  function finishAfterStop() {
    for (let spent = 0; spent < 600 && storyMission; spent++) { player.health = 100; update(); }
  }
  function enemyBulletsNow() { return bullets.filter(bullet => !bullet.fromPlayer).length; }
`;

export function createFireSim(options) {
  const sim = createRuntimeSim(options);
  sim.run(FIRE_SANDBOX_HELPERS);
  return sim;
}

export function startFireMission(sim) {
  sim.reset();
  sim.startMission(FIRE_STEPS, { vehicleKey: 'fireEngine', carPlace: 'fireEngine' });
  sim.run("seatTestPlayerIn(engineNow()); putPlayerAtPlace('fireOne', -100)");
  sim.tick(2);
}

export function reachStopCar(sim) {
  startFireMission(sim);
  sim.run('putOutAllFires(400)');
  sim.tick(2);
}
