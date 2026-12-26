import { createChecker, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createUiSim, readJsSource } from './story-ui-test-helpers.mjs';
const { ok, finish } = createChecker();

function functionSource(file, startMarker) {
  const source = readJsSource(file);
  const start = source.indexOf(startMarker);
  return source.slice(start, source.indexOf('\n}\n', start) + 3);
}

const sim = createUiSim();
const { run, tick } = sim;
run(`var usingTouch = false; var mClicked = false;
  if (typeof net === 'undefined') globalThis.net = {};
  ['netAssignCarId', 'netAbandonCar'].filter(name => typeof globalThis[name] === 'undefined').forEach(name => { globalThis[name] = () => {}; });`);
run(readJsSource('ui/hud.js').match(/^const CAR_ENTER_RADIUS = .*$/m)[0]);
run(functionSource('ui/hud.js', 'function nearestEnterableCar('));
run(functionSource('ui/input.js', 'function toggleCar() {'));
run(functionSource('ui/input.js', 'function armMissionForCar('));

const AMBULANCE = { vehicleKey: 'ambulance', carPlace: 'hospitalCar' };
const STAGE = { type: 'reach', place: 'miloHouse', vehicle: 'ambulance', line: 'story.firstRing.line1' };
const LIMITED = { type: 'reach', place: 'doctor', vehicle: 'ambulance', maxDamage: 0.35, line: 'story.codeRed.line3' };
const BOARD_PATROL = { type: 'board', vehicle: 'patrolCar', place: 'bankLotCar', stars: 1, line: 'story.borrowedCar.line1' };
const guideCalls = () => { run('guideCalls.length = 0; missionLineHistory.length = 0'); sim.guidePass(); return run('guideCalls'); };
const samePoint = (target, point) => target.x === point.x && target.y === point.y;
const placePoint = key => run(`({ x: STORY_PLACES.${key}.x, y: STORY_PLACES.${key}.y })`);
const carPoint = () => run('({ x: storyVehicle(storyMission.step.vehicle).x, y: storyVehicle(storyMission.step.vehicle).y })');

function damageRun(startHealth, loss) {
  sim.reset();
  sim.startMission([STAGE, LIMITED, SAY_IRIS], AMBULANCE);
  run(`storyVehicle('ambulance').health = ${startHealth}`);
  run(`seatTestPlayerIn(storyVehicle('ambulance')); storyVehicle('ambulance').x = STORY_PLACES.miloHouse.x; storyVehicle('ambulance').y = STORY_PLACES.miloHouse.y; putPlayerAtPlace('miloHouse')`);
  tick(1);
  run(`storyVehicle('ambulance').health = ${startHealth - loss}`);
  tick(3);
  return { stepIndex: run('storyMission ? storyMission.stepIndex : -1'), end: run('storyEnds[0] || null') };
}

console.log('1) the damage limit counts from the step start, in points of a standard 100');
{
  const exact = damageRun(100, 35);
  ok(exact.stepIndex === 1 && exact.end === null, 'a loss of 35 passes');
  const over = damageRun(100, 36);
  ok(over.end && over.end.outcome === 'failed' && over.end.reasonKey === 'story.fail.damage', 'a loss of 36 fails with the damage reason');
  const weakExact = damageRun(80, 35);
  ok(weakExact.stepIndex === 1 && weakExact.end === null, 'a loss of 35 passes for a car that starts at 80');
  const weakOver = damageRun(80, 36);
  ok(weakOver.end && weakOver.end.reasonKey === 'story.fail.damage', 'a loss of 36 fails for a car that starts at 80');
  const before = damageRun(40, 0);
  ok(before.stepIndex === 1 && before.end === null, 'damage taken before the step does not count');
  const fractional = damageRun(99.9, 35);
  ok(fractional.stepIndex === 1 && fractional.end === null, 'a loss of 35 passes with a fractional start');
}

console.log('2) boarding the patrol car raises one star and arms no job');
{
  sim.reset();
  run('policeOn = true; wanted = 0; wantedHeat = 0');
  sim.startMission([BOARD_PATROL, SAY_IRIS]);
  tick(1);
  ok(run("storyVehicle('patrolCar') !== null && storyVehicle('patrolCar').storyOwned && cars.includes(storyVehicle('patrolCar'))"), 'the car waits on its spot, marked as story');
  run("player.car = makeServiceCar('police', STORY_PLACES.bankLotCar); player.car.driver = 'player'; cars.push(player.car)");
  tick(1);
  ok(run('storyMission.stepIndex') === 0 && run('wanted') === 0, 'another patrol car does not complete the step');
  run('cars.splice(cars.indexOf(player.car), 1); player.car = null');
  run("player.x = storyVehicle('patrolCar').x; player.y = storyVehicle('patrolCar').y; missionsOn = true; patrol.waitCd = 0");
  run('toggleCar()');
  tick(1);
  ok(run("player.car === storyVehicle('patrolCar')") && run('wanted') === 1, 'the real entry boards the car and the step raises 1 star');
  ok(run('patrol.waitCd') === 0 && run('!patrolActive()'), 'no patrol job is armed');
  tick(60);
  ok(run('isStoryActive()') && run('!patrolActive()') && run('patrol.waitCd') === 0, 'and none starts while the mission runs');
  sim.reset();
  run("policeOn = false; missionsOn = true; patrol.waitCd = 0");
  run("cars.push(makeServiceCar('police', STORY_PLACES.bankLotCar)); player.x = STORY_PLACES.bankLotCar.x; player.y = STORY_PLACES.bankLotCar.y; toggleCar()");
  ok(run('player.car !== null && !player.car.storyOwned && patrol.waitCd > 0'), 'control: the same car without the story mark arms its job');
  sim.reset();
  run("missionsOn = true; rescue.waitCd = 0");
  sim.startMission([{ type: 'board', vehicle: 'ambulance', place: 'hospitalCar', line: 'story.codeRed.line1' }, SAY_IRIS]);
  tick(1);
  run("missionsOn = true; player.x = storyVehicle('ambulance').x; player.y = storyVehicle('ambulance').y; toggleCar()");
  tick(1);
  ok(run("player.car === storyVehicle('ambulance')") && run('rescue.waitCd') === 0 && run('!rescueActive()'), 'the story ambulance arms no rescue job');
}

console.log('3) a mission vehicle left far behind');
{
  sim.reset();
  sim.startMission([LIMITED, SAY_IRIS], AMBULANCE);
  const car = carPoint();
  run(`player.x = ${car.x - 3000}; player.y = ${car.y}`);
  tick(1200);
  ok(run('isStoryActive() && cars.includes(storyVehicle("ambulance"))') && samePoint(carPoint(), car), 'after 1200 ticks the vehicle is still in cars on its spot');
  const calls = guideCalls();
  ok(calls.length === 1 && samePoint(calls[0].target, car), 'the guide points at the vehicle, not at the goal');
}

console.log('4) arriving in another car');
{
  sim.reset();
  sim.startMission([LIMITED, SAY_IRIS], AMBULANCE);
  run("const other = placeTestCar('taxiStand'); other.x = STORY_PLACES.doctor.x; other.y = STORY_PLACES.doctor.y; seatTestPlayerIn(other)");
  tick(3);
  ok(run('storyMission.stepIndex') === 0 && run('storyMission.stepState.needKey') === 'story.need.vehicle', 'the step stays open and asks for the vehicle');
  ok(guideCalls().length === 1 && samePoint(guideCalls()[0].target, carPoint()), 'the guide sends the player back to the vehicle');
}

console.log('5) a blocked board spot');
{
  const carsOnLot = () => run("cars.filter(car => dist(car.x, car.y, STORY_PLACES.bankLotCar.x, STORY_PLACES.bankLotCar.y) < 60).length");
  sim.reset();
  run("placeTestCar('bankLotCar'); putPlayerAtPlace('bankLotCar', -200); updateCamera()");
  sim.startMission([BOARD_PATROL, SAY_IRIS]);
  tick(5);
  ok(run("storyVehicle('patrolCar') === null") && carsOnLot() === 1, 'no vehicle appears while the lot is taken');
  const calls = guideCalls();
  ok(calls.length === 1 && samePoint(calls[0].target, placePoint('bankLotCar')), 'the arrow stays on the place');
  run("cars.splice(0, cars.length, ...cars.filter(car => dist(car.x, car.y, STORY_PLACES.bankLotCar.x, STORY_PLACES.bankLotCar.y) > 60))");
  tick(1);
  ok(run("storyVehicle('patrolCar') !== null && cars.includes(storyVehicle('patrolCar'))") && carsOnLot() === 1, 'one vehicle appears after the spot is free');
  ok(samePoint(guideCalls()[0].target, run("({ x: storyVehicle('patrolCar').x, y: storyVehicle('patrolCar').y })")), 'and the arrow moves to it');
}

console.log('6) people from props leave with their step');
{
  const peopleNames = () => run('peds.map(ped => ped.who).sort().join()');
  const trackedNames = () => run('storyMission.actors.people.map(ped => ped.who).sort().join()');
  sim.reset();
  sim.startMission([
    { type: 'reach', place: 'woundedMan', line: 'story.codeRed.line2', props: { person: { who: 'wounded', place: 'woundedMan' } } },
    { type: 'reach', place: 'doctor', line: 'story.codeRed.line3' },
    SAY_IRIS,
  ]);
  run("spawnStoryPerson('gunman', 'taxiStand'); peds.push(makePed(STORY_PLACES.woundedMan.x + 60, STORY_PLACES.woundedMan.y, 'civ')); peds.at(-1).who = 'bystander'");
  ok(peopleNames() === 'bystander,gunman,wounded' && trackedNames() === 'gunman,wounded', 'the prop person is there with a gunman and a bystander');
  run("putPlayerAtPlace('woundedMan', 5)");
  tick(1);
  ok(run('storyMission.stepIndex') === 1, 'the step completed');
  ok(peopleNames() === 'bystander,gunman' && trackedNames() === 'gunman', 'only the prop person is gone, from peds and from the mission');
}

finish();
