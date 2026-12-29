import { createRuntimeSim } from './story-runtime-test-helpers.mjs';
import { loadCarEntry } from './story-ui-test-helpers.mjs';

const ROADBLOCK_HELPERS = `
  var VEHICLE_MAKERS = { saloon: car => car, bus: makeBus, spider: makeSpider, motorbike: makeMoto };
  var blockers = () => cars.filter(car => car.storyBlocker);
  var isAtSpot = (car, spot) => !!car && Math.hypot(car.x - spot.x, car.y - spot.y) < 0.01 && car.angle === spot.angle;
  var carsAtSpots = key => STORY_ROADBLOCKS[key].spots.map(spot => blockers().find(car => isAtSpot(car, spot)));
  var deckEdges = key => {
    const [, second, third] = STORY_ROADBLOCKS[key].spots, middle = (second.y + third.y) / 2;
    const walk = step => {
      let y = middle;
      while (!boxHits(second.x, y + step, 0.01, 0.01) && Math.abs(y - middle) < 600) y += step;
      return Math.round(y + step / 2);
    };
    return [walk(-0.5), walk(0.5)];
  };
  var lanesOf = (key, maker) => {
    const { spots } = STORY_ROADBLOCKS[key], [top, bottom] = deckEdges(key);
    const { colH } = maker(makeParked(0, 0, 0));
    const between = spots.slice(1).map((spot, index) => (spot.y + spots[index].y) / 2);
    return [top + colH, ...between, ...spots.map(spot => spot.y), bottom - colH].filter(y => y >= top + colH && y <= bottom - colH);
  };
  var clearLooseCars = () => {
    for (let i = cars.length - 1; i >= 0; i--) if (!cars[i].storyBlocker) cars.splice(i, 1);
  };
  var driveForward = ticks => {
    const car = player.car;
    __curInput = { ...__curInput, ax: 0, ay: -1 };
    for (let tick = 0; tick < ticks && player.car === car; tick++) {
      car.health = 1000; player.health = 100;
      update();
    }
    __curInput = { ...__curInput, ay: 0 };
  };
  var boardVehicle = (name, x, y) => {
    const car = VEHICLE_MAKERS[name](makeParked(x, y, 0));
    cars.push(car);
    seatTestPlayerIn(car);
    car.speed = car.top;
    return car;
  };
  var driveAcross = (name, key, y) => {
    clearLooseCars();
    const x = STORY_ROADBLOCKS[key].spots[0].x;
    const car = boardVehicle(name, x - 300, y);
    let furthest = car.x;
    for (let tick = 0; tick < 150 && furthest < x + 100 && player.car === car; tick++) {
      driveForward(1);
      furthest = Math.max(furthest, car.x);
    }
    player.car = null;
    cars.splice(cars.indexOf(car), 1);
    return furthest - x;
  };
`;

export const ROADBLOCK_KEYS = ['golfEast', 'coralEast', 'pelican'];

export const roadblockStep = (roadblocks, place = 'miloHouse') => ({
  type: 'reach', place, line: 'story.firstRing.line1', ...(roadblocks ? { roadblocks } : {}),
});

export function createRoadblockSim(options) {
  const sim = createRuntimeSim(options);
  loadCarEntry(sim);
  sim.run(ROADBLOCK_HELPERS);
  sim.startRoadblocks = (...steps) => {
    sim.reset();
    return sim.startMission(steps);
  };
  return sim;
}
