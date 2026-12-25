import vm from 'node:vm';
import { createRuntimeSim, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { readJsSource } from './story-ui-test-helpers.mjs';

const RENDER_CAR_FILES = ['render/render-trees.js', 'render/render-vehicles.js', 'render/render-cars.js'];

export const ESCAPE_STEPS = (gunmen, hunters) => [
  { type: 'escape', place: 'chinatown', gunmen, hunters, line: 'story.salsBill.line1' },
  SAY_IRIS,
];

export const RESPRAY_STEPS = [
  { type: 'respray', place: 'salGarage', vehicle: 'armoredVan', line: 'story.payday.line2' },
  SAY_IRIS,
];

const CHASE_SANDBOX_HELPERS = `
  var routeCallFrames = [], padCalls = [], paintFills = [];
  function roundRect() {} function fillPolygon() {}
  const originalRouteTo = storyRouteTo;
  storyRouteTo = (...args) => { routeCallFrames.push(matchElapsedFrames); return originalRouteTo(...args); };
  const originalGaragePad = drawGaragePad;
  drawGaragePad = (x, y) => { padCalls.push({ x, y }); originalGaragePad(x, y); };
  function putPlayerOnRoad(x, y) {
    const spot = nearestRoadSpot(x, y), point = edgePos(edges[spot.edgeIndex], spot.t);
    player.x = point.x; player.y = point.y; player.health = 100; player.car = null;
  }
  function huntersNow() { return cars.filter(car => car.storyDrive && car.storyDrive.mode === 'hunt'); }
  function distanceToPlayer(car) { return dist(car.x, car.y, player.x, player.y); }
  function distanceFromRail(car) {
    const point = edgePos(edges[car.edge], car.t);
    return dist(car.x, car.y, point.x, point.y);
  }
  function holdPlayerAndTick(ticks, onTick) {
    const home = { x: player.x, y: player.y };
    for (let index = 0; index < ticks; index++) {
      player.x = home.x; player.y = home.y; player.health = 100; downT = 0;
      if (onTick) onTick(index);
      update();
    }
  }
  function closestHunterDistance(ticks) {
    let closest = Infinity;
    holdPlayerAndTick(ticks, () => { huntersNow().forEach(car => { closest = Math.min(closest, distanceToPlayer(car)); }); });
    return closest;
  }
  function placeCarAtMissionGarage(speed, offsetX) {
    const garage = STORY_PLACES.salGarage, car = storyVehicle('armoredVan');
    car.x = garage.x + offsetX; car.y = garage.y;
    seatTestPlayerIn(car);
    car.speed = speed;
    return car;
  }
  function hunterOnRoad(edgeIndex, t) {
    const car = makeTrafficCar(edgeIndex, 1, t);
    cars.push(car);
    putStoryCarOnRoad(car, storyRouteTo(player.x, player.y), 'hunt');
    car.speed = 6;
    return car;
  }
  function speedAfterJunctionSlowdown(edgeIndex, share) {
    const hunter = hunterOnRoad(edgeIndex, 0.4), realShare = junctionSpeedShare;
    junctionSpeedShare = () => share;
    driveStoryCar(hunter);
    junctionSpeedShare = realShare;
    return hunter.speed;
  }
  function recordPaint(car) {
    paintFills = [];
    const realContext = ctx;
    const gradient = { addColorStop() {} };
    ctx = new Proxy({}, { get: (target, name) => typeof realContext[name] === 'function' ? () => gradient : realContext[name],
      set: (target, name, value) => { if (name === 'fillStyle') paintFills.push(String(value)); return true; } });
    drawCarBody(car, 0);
    ctx = realContext;
    return paintFills.slice();
  }
`;

export function createChaseSim(options) {
  const sim = createRuntimeSim(options);
  RENDER_CAR_FILES.forEach(file => vm.runInContext(readJsSource(file), sim.context, { filename: file }));
  sim.run(CHASE_SANDBOX_HELPERS);
  sim.startEscape = (gunmen, hunters, x = 4256, y = 3260) => {
    sim.reset();
    sim.run(`putPlayerOnRoad(${x}, ${y})`);
    sim.run('routeCallFrames.length = 0');
    sim.startMission(ESCAPE_STEPS(gunmen, hunters));
  };
  sim.startRespray = () => {
    sim.reset();
    sim.startMission(RESPRAY_STEPS, { vehicleKey: 'armoredVan', carPlace: 'salGarage', reward: 0 });
    sim.run('raiseStoryWanted(3)');
  };
  return sim;
}
