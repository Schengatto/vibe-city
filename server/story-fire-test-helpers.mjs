import { createRuntimeSim } from './story-runtime-test-helpers.mjs';
import { readJsSource } from './story-ui-test-helpers.mjs';

const CAR_ENTRY_FUNCTIONS = [
  ['ui/hud.js', 'nearestEnterableCar'], ['ui/input.js', 'armMissionForCar'], ['ui/input.js', 'tossDriver'], ['ui/input.js', 'toggleCar'],
];

function carEntrySource() {
  const enterRadius = readJsSource('ui/hud.js').match(/^const CAR_ENTER_RADIUS = .*$/m)[0];
  const functions = CAR_ENTRY_FUNCTIONS.map(([file, name]) => {
    const source = readJsSource(file), start = source.indexOf(`function ${name}(`);
    return source.slice(start, source.indexOf('\n}\n', start) + 2);
  });
  return [enterRadius, ...functions].join('\n');
}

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
  const RAM_RUN_UP = 110, RAM_TICKS = 24;
  function putFleeingCarBackAtRest(car) {
    if (!car.ramStart) car.ramStart = { edge: car.edge, t: car.t, x: car.x, y: car.y, angle: car.angle };
    Object.assign(car, car.ramStart, { speed: 0, kvx: 0, kvy: 0, kox: 0, koy: 0, koa: 0 });
  }
  function ramFleeingCarOnce() {
    const car = fleeingNow(), engine = engineNow();
    putFleeingCarBackAtRest(car);
    player.car = engine; engine.driver = 'player'; engine.role = 'player';
    engine.angle = car.angle + Math.PI; engine.x = car.x + dcos(car.angle) * RAM_RUN_UP; engine.y = car.y + dsin(car.angle) * RAM_RUN_UP;
    player.x = engine.x; player.y = engine.y;
    const healthBefore = car.health;
    for (let tickIndex = 0; tickIndex < RAM_TICKS && car.health === healthBefore; tickIndex++) {
      engine.speed = 6; player.health = 100;
      update();
    }
  }
  function finishAfterStop() {
    for (let spent = 0; spent < 600 && storyMission; spent++) { player.health = 100; update(); }
  }
  function enemyBulletsNow() { return bullets.filter(bullet => !bullet.fromPlayer).length; }
  var usingTouch = false, net = { mode: null };
  function shootCar(car, count, flame) {
    for (let shot = 0; shot < count; shot++) {
      bullets.length = 0;
      bullets.push({ x: car.x, y: car.y, vx: 0, vy: 0, life: 5, fromPlayer: true, dmg: 10, flame });
      updateBullets();
    }
  }
  function fireRocketAtCar(car) {
    rockets.push({ x: car.x - 4, y: car.y, vx: 4, vy: 0, life: 120, src: null, owner: player });
    updateRockets();
  }
  function ramsToDisable(rammerMass, carMass) {
    const car = fleeingNow();
    const rammer = makeParked(car.x - 40, car.y, 0);
    rammer.driver = 'player'; rammer.mass = rammerMass; car.mass = carMass;
    let rams = 0;
    for (; !getawayDisabled(car) && rams < 100; rams++) reportPlayerCrash(rammer, car, { nx: 1, ny: 0 }, 5);
    return rams;
  }
  function driveFleeingCarUntouched(ticks) {
    const car = fleeingNow();
    let driven = 0;
    for (let spent = 0; spent < ticks && storyMission && fleeingNow() === car; spent++) {
      const from = { x: car.x, y: car.y };
      player.health = 100; storyMission.stepState.lostTicks = 0;
      update();
      driven += dist(from.x, from.y, car.x, car.y);
    }
    return driven;
  }
  function runningJobs() {
    return [taxiActive(), pizzaActive(), rescueActive(), patrolActive(), firejobActive(), truckerActive()].filter(Boolean).length +
      [taxi, pizza, rescue, patrol, firejob, trucker].filter(job => job.waitCd > 0).length;
  }
`;

export function createFireSim(options) {
  const sim = createRuntimeSim(options);
  sim.run(FIRE_SANDBOX_HELPERS);
  sim.run(carEntrySource());
  return sim;
}

export function startFireMission(sim) {
  sim.reset();
  sim.startMission(FIRE_STEPS, { vehicleKey: 'fireEngine', carPlace: 'fireEngine' });
  sim.run("seatTestPlayerIn(engineNow()); putPlayerAtPlace('fireOne', -100)");
  sim.tick(2);
}

export function startArmoredChase(sim, steps) {
  sim.reset();
  sim.run("putPlayerAtPlace('deputyStart'); player.y -= 890");
  sim.startMission(steps);
}

export function reachStopCar(sim) {
  startFireMission(sim);
  sim.run('putOutAllFires(400)');
  sim.tick(2);
}
