import { createStorySim } from './story-test-kit.mjs';

export function createChecker() {
  let pass = 0, fail = 0;
  return {
    ok(condition, message) {
      if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
    },
    finish() {
      console.log(`\n${pass} passed, ${fail} failed`);
      process.exit(fail ? 1 : 0);
    },
  };
}

export const REACH_MILO = { type: 'reach', place: 'miloHouse', line: 'story.firstRing.line1' };
export const SAY_IRIS = { type: 'say', who: 'iris', text: 'story.firstRing.say3', line: 'story.firstRing.line3' };

const SANDBOX_HELPERS = `
  gameEvents.enabled = true;
  var storyEnds = [], wantedChanges = [];
  gameEvents.on('story:end', event => storyEnds.push(event));
  gameEvents.on('wanted:change', event => wantedChanges.push(event));
  function resetStoryTest() {
    quitStory();
    storyProgress = emptyStoryProgress();
    storyEnds.length = 0; wantedChanges.length = 0;
    downT = 0; wanted = 0; wantedHeat = 0; crimeCd = 0; cash = 0; missionsOn = true;
    player.car = null; started = true;
    cars.length = 0; peds.length = 0; fires.length = 0;
    taxi.phase = 'idle'; taxi.fare = null;
    putPlayerAtPlace('spawnPhone');
  }
  function putPlayerAtPlace(placeKey, offsetX = 0) {
    player.x = STORY_PLACES[placeKey].x + offsetX; player.y = STORY_PLACES[placeKey].y;
  }
  function placeTestCar(placeKey) {
    const place = STORY_PLACES[placeKey];
    const car = makeParked(place.x, place.y, place.angle || 0);
    cars.push(car);
    return car;
  }
  function seatTestPlayerIn(car) {
    player.car = car; car.driver = 'player'; car.role = 'player'; car.speed = 0;
    player.x = car.x; player.y = car.y;
  }
  function liveStoryEntities() {
    return [...cars, ...peds, ...fires].filter(entity => entity.storyOwned);
  }
`;

export function createRuntimeSim(options) {
  const sim = createStorySim(options);
  sim.run(SANDBOX_HELPERS);
  sim.reset = () => sim.run('resetStoryTest()');
  sim.startMission = (steps, { id = 1, reward = 100, vehicleKey = null, carPlace = null } = {}) => {
    const trigger = vehicleKey
      ? `{ type: 'car', place: '${carPlace}', vehicle: '${vehicleKey}' }`
      : `{ type: 'phone', place: 'spawnPhone', who: 'iris' }`;
    const def = `({ id: ${id}, key: 'testMission${id}', act: 1, after: [], reward: ${reward}, trigger: ${trigger}, steps: ${JSON.stringify(steps)} })`;
    return sim.run(`startStoryMission(${def}, ${vehicleKey ? `placeTestCar('${carPlace}')` : 'null'})`);
  };
  return sim;
}
