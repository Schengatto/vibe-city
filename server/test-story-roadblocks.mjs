import { createChecker } from './story-runtime-test-helpers.mjs';
import { createRoadblockSim, roadblockStep, ROADBLOCK_KEYS } from './story-roadblock-test-helpers.mjs';

const MAX_GAP = 8;
const VEHICLES = ['bus', 'saloon', 'spider', 'motorbike'];

const { ok, finish } = createChecker();
const sim = createRoadblockSim();
const { run } = sim;

console.log('1) four cars at each roadblock');
sim.startRoadblocks(roadblockStep(ROADBLOCK_KEYS));
ok(run('blockers().length') === 12, 'all twelve cars stand from the start');
for (const key of ROADBLOCK_KEYS) ok(run(`carsAtSpots('${key}').filter(Boolean).length`) === 4, `${key}: the four cars are at their spots`);
ok(run("blockers().every(car => car.wasPolice && car.role === 'parked' && car.driver === 'crook' && car.storyOwned)"), 'they are parked police cars that nobody can enter');
ok(run('blockers().every(car => storyMission.actors.cars.includes(car) && !Object.values(storyMission.vehicles).includes(car))'), 'they are actors, not vehicles of the mission');
ok(run('blockers().every(car => nearestEnterableCar(cars, car.x, car.y, 30) === null)'), 'nearestEnterableCar never returns one');

console.log('2) the edges are closed with the step');
ok(run('[...storyClosedEdges()].join()') === '718,729,739', 'the three edges are closed');
ok(run('[...storyRouteTo(player.x, player.y).closedEdges].join()') === '718,729,739', 'a new route keeps them');
sim.startRoadblocks(roadblockStep(null));
ok(run('storyClosedEdges().size') === 0, 'a step without roadblocks closes nothing');
run('quitStory()');
ok(run('storyClosedEdges().size') === 0, 'without a mission nothing is closed');

console.log('3) a taken spot does not hold the step');
sim.reset();
run('var standing = makeParked(STORY_ROADBLOCKS.golfEast.spots[1].x, STORY_ROADBLOCKS.golfEast.spots[1].y, 0); cars.push(standing)');
sim.startMission([roadblockStep(['golfEast']), roadblockStep(['golfEast'], 'sal')]);
run('tickStory()');
ok(run("carsAtSpots('golfEast').map(Boolean).join()") === 'true,false,true,true', 'the other three appear');
ok(run('storyClosedEdges().has(718)'), 'the edge is closed all the same');
run("putPlayerAtPlace('miloHouse'); tickStory()");
ok(run('storyMission.stepIndex') === 1, 'the step ends with the car still on the deck');
run('cars.splice(cars.indexOf(standing), 1); tickStory()');
ok(run("carsAtSpots('golfEast').filter(Boolean).length") === 4, 'the fourth appears when the spot is free');

console.log('4) no gap across the deck');
sim.startRoadblocks(roadblockStep(ROADBLOCK_KEYS));
for (const key of ROADBLOCK_KEYS) {
  const widest = run(`(() => {
    const [top, bottom] = deckEdges('${key}');
    const spans = carsAtSpots('${key}').map(car => [car.y - carProj(car, 0, 1), car.y + carProj(car, 0, 1)]);
    const ends = [top, ...spans.map(span => span[1])], starts = [...spans.map(span => span[0]), bottom];
    return Math.max(...starts.map((start, index) => start - ends[index]));
  })()`);
  ok(widest <= MAX_GAP, `${key}: the widest gap is ${widest.toFixed(1)} px, at most ${MAX_GAP}`);
}

console.log('5) no vehicle passes at top speed');
for (const key of ROADBLOCK_KEYS) {
  for (const name of VEHICLES) {
    sim.startRoadblocks(roadblockStep([key]));
    const reached = run(`Math.max(...lanesOf('${key}', VEHICLE_MAKERS.${name}).map(y => driveAcross('${name}', '${key}', y)))`);
    ok(reached < 0, `${key}: a ${name} stops before the cars (${Math.round(reached)} px)`);
    sim.startRoadblocks(roadblockStep(null));
    const free = run(`Math.min(...lanesOf('${key}', VEHICLE_MAKERS.${name}).map(y => driveAcross('${name}', '${key}', y)))`);
    ok(free >= 100, `${key}: without the roadblock the ${name} passes (${Math.round(free)} px)`);
  }
}

console.log('6) ramming moves nothing');
sim.startRoadblocks(roadblockStep(['golfEast']));
run(`clearLooseCars(); var rammedCars = blockers().slice();
  boardVehicle('bus', STORY_ROADBLOCKS.golfEast.spots[0].x - 300, STORY_ROADBLOCKS.golfEast.spots[1].y); driveForward(600)`);
ok(run('player.car.x > STORY_ROADBLOCKS.golfEast.spots[0].x - 100'), 'the bus is pushing against the cars');
ok(run(`rammedCars.every((car, index) => cars.includes(car)
  && Math.hypot(car.x - STORY_ROADBLOCKS.golfEast.spots[index].x, car.y - STORY_ROADBLOCKS.golfEast.spots[index].y) < 4)`), 'within a tick a shove stays under 4 px');
run('tickStory()');
ok(run("carsAtSpots('golfEast').every((car, index) => car === rammedCars[index])"), 'after 600 ticks the same cars are at their spots');
ok(run('rammedCars.every(car => car.speed === 0 && car.kvx === 0 && car.kvy === 0 && car.kox === 0 && car.koy === 0 && car.yaw === 0)'), 'and they are still');

console.log('7) a junction with no way to the goal');
const exits = run(`(() => {
  const index = nodes.findIndex(node => node.edges.length > 2);
  const [first, ...others] = nodes[index].edges;
  const route = {
    goal: { edgeIndex: edges.findIndex((edge, at) => !nodes[index].edges.includes(at)), t: 0.5 },
    nodeDistance: nodes.map(() => Infinity), closedEdges: new Set([first]),
  };
  const chosen = () => storyRouteExit(route, index, { edgeIndex: others[0], direction: 1 }).edgeIndex;
  const whileOneIsClosed = chosen();
  route.closedEdges = new Set(nodes[index].edges);
  return { first, whileOneIsClosed, whileAllAreClosed: chosen(), all: nodes[index].edges };
})()`);
ok(exits.whileOneIsClosed !== exits.first, `an open exit is taken (edge ${exits.whileOneIsClosed}, closed ${exits.first})`);
ok(exits.all.includes(exits.whileAllAreClosed), 'with every exit closed one is still given');

finish();
