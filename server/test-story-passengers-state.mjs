import { createChecker } from './story-runtime-test-helpers.mjs';
import { createPassengerSim, GUEST_STEP, ONE, TWO, THREE } from './story-passengers-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createPassengerSim();
const { run } = sim;
const { guests, apart, seats } = GUEST_STEP;

function legalMoves(statuses) {
  const riders = guests.filter((guest, index) => statuses[index] === 'riding');
  const enemyAboard = guest => apart.includes(guest.id) && riders.some(rider => apart.includes(rider.id));
  return guests.flatMap((guest, index) => {
    if (statuses[index] === 'riding') return [{ index, place: guest.stop, next: 'delivered' }];
    if (statuses[index] !== 'waiting' || riders.length >= seats || enemyAboard(guest)) return [];
    return [{ index, place: guest.pickup, next: 'riding' }];
  });
}

const nearestByRoad = places => run(`(() => {
  const route = storyRouteTo(player.x, player.y);
  const road = key => storyRoadDistance(route, STORY_PLACES[key].x, STORY_PLACES[key].y);
  return ${JSON.stringify(places)}.reduce((best, key) => (road(key) < road(best) ? key : best));
})()`);

console.log('1) every state that can be reached');
{
  const faults = { statuses: [], target: [], deadEnd: [], unfinished: [] };
  const seen = new Set();
  const explore = (path, statuses) => {
    sim.startGuests();
    sim.visit(...path);
    if (statuses.every(status => status === 'delivered')) {
      if (run('storyMission.stepIndex') !== 1) faults.unfinished.push(path.join());
      return;
    }
    seen.add(statuses.join());
    if (sim.statuses() !== statuses.join()) faults.statuses.push(path.join());
    const moves = legalMoves(statuses);
    if (!moves.length) { faults.deadEnd.push(path.join()); return; }
    if (run('targetKey()') !== nearestByRoad(moves.map(move => move.place))) faults.target.push(path.join());
    moves.forEach(({ index, place, next }) => explore([...path, place], statuses.with(index, next)));
  };
  explore([], guests.map(() => 'waiting'));
  ok(seen.size > 10, `${seen.size} states walked`);
  ok(!faults.statuses.length, `every legal stop moves its guest ${faults.statuses[0] || ''}`);
  ok(!faults.deadEnd.length, 'no state is without a legal spot');
  ok(!faults.target.length, `the target is the nearest legal spot by road ${faults.target[0] || ''}`);
  ok(!faults.unfinished.length, 'every full walk ends the step');
}

console.log('2) changing car');
{
  sim.startGuests();
  sim.visit(ONE.pickup);
  run('leaveTheCar(); tickTimes(2); seatInStreetCar(); tickStory()');
  ok(sim.statuses().startsWith('riding'), 'the guest is still on board in the new car');
  sim.visit(ONE.stop);
  ok(sim.statuses().startsWith('delivered'), 'and is delivered from it');
}

console.log('3) one route per change of state');
{
  run('var routeCalls = 0, realRouteTo = storyRouteTo; storyRouteTo = (...args) => { routeCalls++; return realRouteTo(...args); };');
  sim.startGuests();
  ok(run('routeCalls') === 1, 'one route at the start');
  run('tickTimes(100)');
  ok(run('routeCalls') === 1, 'none while nothing changes');
  sim.visit(ONE.pickup);
  run(`tickTimes(100); standAt('${TWO.pickup}'); tickTimes(100)`);
  ok(run('routeCalls') === 2, 'one more for the pickup, none while waiting or warned');
  run('storyRouteTo = realRouteTo');
}

const BLOCK_ONE = `var blocker = makeParked(STORY_PLACES.${ONE.pickup}.x, STORY_PLACES.${ONE.pickup}.y, 0); blocker.role = 'traffic'; cars.push(blocker)`;
const peopleCount = id => run(`guestPeople('${id}').length`);

console.log('4) a guest whose spot is blocked');
{
  sim.startGuests({ inCar: false, beforeStart: BLOCK_ONE });
  run('tickTimes(5)');
  ok(peopleCount(ONE.id) === 0 && peopleCount(TWO.id) === 1 && peopleCount(THREE.id) === 1, 'he is missing, the others stand');
  run('cars.splice(cars.indexOf(blocker), 1); tickTimes(3)');
  ok(peopleCount(ONE.id) === 1, 'he is placed once when the spot is free');
  ok(run(`(() => { const [person] = guestPeople('${ONE.id}'); return person.role === 'story' && person.storyOwned && !person.storyHome; })()`),
    'a waiting guest is a story person without a home');
  sim.startGuests({ beforeStart: BLOCK_ONE });
  sim.visit(ONE.pickup);
  run('cars.splice(cars.indexOf(blocker), 1); tickTimes(3)');
  ok(sim.statuses().startsWith('riding') && peopleCount(ONE.id) === 0, 'he can be picked up without ever being placed');
}

console.log('5) the person at the pickup');
{
  sim.startGuests();
  sim.visit(ONE.pickup);
  ok(peopleCount(ONE.id) === 0, 'he disappears even next to the player');
  ok(run(`storyMission.actors.people.every(person => person.who !== '${ONE.id}')`), 'and leaves the mission actors');
  sim.startGuests();
  run(`knockPed(guestPeople('${ONE.id}')[0], 0, 5); peds.splice(peds.indexOf(guestPeople('${ONE.id}')[0]), 1); tickTimes(3)`);
  ok(peopleCount(ONE.id) === 0, 'a guest who was run over is not placed again');
  sim.visit(ONE.pickup);
  ok(sim.statuses().startsWith('riding'), 'and can be picked up');
}

const nothingOfTheStoryLeft = () => run("peds.every(person => person.role !== 'story' && STORY_ENTITY_FLAGS.every(flag => !(flag in person)))");
const isCivilian = id => run(`guestPeople('${id}').length === 1 && guestPeople('${id}')[0].role === 'civ' && !guestPeople('${id}')[0].armed`);

console.log('6) after the mission');
{
  sim.startGuests();
  run(`standAt('${TWO.pickup}', 400); tickStory(); quitStory()`);
  ok(nothingOfTheStoryLeft() && isCivilian(TWO.id), 'quit: the guest near the player is a civilian');
  ok(peopleCount(ONE.id) === 0 && peopleCount(THREE.id) === 0, 'quit: the far ones are gone');
  sim.startGuests();
  sim.visit(ONE.pickup);
  run(`standAt('${TWO.pickup}'); tickTimes(300)`);
  ok(!sim.isActive() && nothingOfTheStoryLeft() && isCivilian(TWO.id) && peopleCount(THREE.id) === 0, 'failed: the same');
  sim.startGuests();
  sim.visit(ONE.pickup, ONE.stop, TWO.pickup, THREE.pickup, TWO.stop, THREE.stop);
  run('matchElapsedFrames += 10000; tickStory()');
  ok(run("storyEnds.at(-1).outcome === 'passed'") && nothingOfTheStoryLeft(), 'passed: nothing of the story is left');
}

finish();
