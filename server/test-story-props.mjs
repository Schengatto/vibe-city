import { createChecker, createRuntimeSim, SAY_IRIS } from './story-runtime-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run, tick } = sim;
const ACCOUNTANT_STEP = {
  type: 'reach', place: 'accountantCar', rolling: true, radius: 400, line: 'story.accountant.line1',
  props: { vehicle: { vehicle: 'accountantCar', place: 'accountantCar' } },
};
const carsOnSpot = () => run("cars.filter(c => dist(c.x, c.y, STORY_PLACES.accountantCar.x, STORY_PLACES.accountantCar.y) < 30).length");

console.log('1) a step does not finish while its props wait');
{
  sim.reset();
  run("placeTestCar('accountantCar').runVehicle = true");
  sim.startMission([ACCOUNTANT_STEP, SAY_IRIS]);
  run("putPlayerAtPlace('accountantCar', 100)");
  tick(3);
  ok(run('storyMission.stepIndex') === 0 && run("storyVehicle('accountantCar')") === null, 'a blocked prop keeps the step from advancing');
  run('cars.length = 0');
  tick(1);
  ok(run("storyVehicle('accountantCar') !== null") && run('storyMission.stepIndex') === 1, 'once the prop exists the step advances on that tick');
}

console.log('2) retry of a mission built like mission 6');
{
  sim.reset();
  sim.startMission([ACCOUNTANT_STEP, SAY_IRIS]);
  run("putPlayerAtPlace('accountantCar', 100)");
  run("endStoryMission('failed', 'story.fail.time')");
  ok(run("cars.some(c => c.storyVehicleKey === 'accountantCar' && !c.storyOwned && c.role === 'parked')"), 'the first try leaves the car parked on the spot');
  run('storyVehicleBeforeRetry = cars.find(c => c.storyVehicleKey === "accountantCar")');
  sim.startMission([ACCOUNTANT_STEP, SAY_IRIS]);
  ok(run("storyVehicle('accountantCar') !== null && storyVehicle('accountantCar') !== storyVehicleBeforeRetry"), 'on the retry a new vehicle exists');
  ok(carsOnSpot() === 1, 'only one car is on the spot');
  ok(run("storyVehicle('accountantCar').health") === 100, 'the new car has full health');
  ok(run('!cars.includes(storyVehicleBeforeRetry)'), 'the leftover is gone');
}

console.log('3) leftovers and other cars that must stay');
{
  sim.reset();
  sim.startMission([ACCOUNTANT_STEP, SAY_IRIS]);
  run("putPlayerAtPlace('accountantCar', 100)");
  run("endStoryMission('failed', 'story.fail.time')");
  run("driven = cars.find(c => c.storyVehicleKey === 'accountantCar'); driven.driver = 'player'");
  sim.startMission([ACCOUNTANT_STEP, SAY_IRIS]);
  ok(run('cars.includes(driven)') && run("storyVehicle('accountantCar')") === null, 'a leftover the player drives is never removed');

  sim.reset();
  run("placeTestCar('accountantCar').runVehicle = true");
  sim.startMission([ACCOUNTANT_STEP, SAY_IRIS]);
  ok(carsOnSpot() === 1 && run("storyVehicle('accountantCar')") === null, 'an ordinary car on the spot is never removed');
}

console.log('3b) a leftover whose centre is off the spot but whose box reaches it');
{
  sim.reset();
  sim.startMission([ACCOUNTANT_STEP, SAY_IRIS]);
  run("putPlayerAtPlace('accountantCar', 100)");
  run("endStoryMission('failed', 'story.fail.time')");
  run("shifted = cars.find(c => c.storyVehicleKey === 'accountantCar'); shifted.x += 40 * Math.cos(shifted.angle); shifted.y += 40 * Math.sin(shifted.angle)");
  ok(run("dist(shifted.x, shifted.y, STORY_PLACES.accountantCar.x, STORY_PLACES.accountantCar.y)") > 28, 'the leftover centre is past the vehicle reach');
  ok(run("!storySpotFree(STORY_PLACES.accountantCar.x, STORY_PLACES.accountantCar.y, STORY_VEHICLE_SPOT_REACH)"), 'the leftover box still blocks the spot');
  sim.startMission([ACCOUNTANT_STEP, SAY_IRIS]);
  ok(run('!cars.includes(shifted)'), 'the shifted leftover is removed');
  ok(run("storyVehicle('accountantCar') !== null") && carsOnSpot() === 1, 'the mission vehicle is placed on the spot');
}

console.log('4) the free spot check uses the car box');
{
  const spotFree = (spot, car, reach) => run(`(() => {
    const spot = STORY_PLACES.${spot};
    cars.length = 0;
    cars.push({ x: spot.x + ${car.dx}, y: spot.y + ${car.dy || 0}, angle: ${car.angle || 0}, w: ${car.w}, h: ${car.h} });
    const free = storySpotFree(spot.x, spot.y, ${reach});
    cars.length = 0;
    return free;
  })()`);
  ok(run('STORY_PERSON_SPOT_REACH') === 12 && run('STORY_VEHICLE_SPOT_REACH') === 28, 'the reach constants are 12 and 28');
  ok(spotFree('woundedMan', { dx: 25, w: 88, h: 28 }, 12) === false, 'a bus centred 25 px from a person spot blocks it');
  ok(spotFree('woundedMan', { dx: 25, w: 46, h: 24 }, 12) === false, 'a car centred 25 px from a person spot blocks it');
  ok(spotFree('woundedMan', { dx: 60, w: 46, h: 24 }, 12) === true, 'a car whose box ends 37 px away leaves a person spot free');
  ok(spotFree('taxiStand', { dx: 46, w: 46, h: 24 }, 28) === false, 'a car just ahead of a vehicle spot blocks it');
  ok(spotFree('taxiStand', { dx: 150, w: 46, h: 24 }, 28) === true, 'a car clearly outside leaves the spot free');
}

console.log('5) a handler that ends the mission and returns done');
{
  run("globalThis.probeStarts = 0; registerStoryStep('endsItself', { tick: () => { endStoryMission('failed', 'story.fail.time'); return { done: true }; } }); registerStoryStep('probe', { start: () => { probeStarts++; }, tick: () => null })");
  sim.reset();
  sim.startMission([{ type: 'endsItself', line: 'story.firstRing.line1' }, { type: 'probe', line: 'story.firstRing.line1' }]);
  tick(1);
  ok(run('storyMission') === null && run('storyEnds.length') === 1 && run('storyEnds[0].outcome') === 'failed', 'the mission ended once, as failed');
  ok(run('probeStarts') === 0, 'the next step was never entered');
  run("delete STORY_STEPS.endsItself; delete STORY_STEPS.probe");
}

console.log('6) people kept over three steps');
{
  const leg = (place, extra = {}) => ({ type: 'reach', place, line: 'story.firstRing.line1', ...extra });
  const STEPS = [
    leg('miloHouse', { keepProps: true, props: { people: [{ who: 'harlan', place: 'meetingHarlan' }, { who: 'krane', place: 'meetingKrane' }] } }),
    leg('sal', { keepProps: true }),
    leg('miloHouse'),
    leg('sal'),
  ];
  const goTo = place => { run(`putPlayerAtPlace('${place}')`); tick(1); };
  const sameTwo = () => run('storyMission.stepState.propPeople.length === 2 && storyMission.stepState.propPeople.every((ped, index) => ped === meeting[index] && peds.includes(ped))');
  const start = () => {
    sim.reset();
    sim.startMission(STEPS);
    run('var meeting = [...storyMission.stepState.propPeople]');
  };
  start();
  ok(run('meeting.length') === 2, 'two people in the first step');
  goTo('miloHouse');
  ok(run('storyMission.stepIndex') === 1 && sameTwo(), 'the same two in the second');
  goTo('sal');
  ok(run('storyMission.stepIndex') === 2 && sameTwo(), 'and in the third');
  goTo('miloHouse');
  ok(run('storyMission.stepIndex === 3 && meeting.every(ped => !peds.includes(ped) || !ped.storyOwned)'), 'gone at the first step without them');
  ok(run('storyMission.actors.people.length') === 0, 'the mission holds none of them');
  for (const [label, end] of [['failed', "endStoryMission('failed', 'story.fail.time')"], ['quit', 'quitStory()']]) {
    start();
    goTo('miloHouse');
    run(end);
    ok(run('meeting.every(ped => !ped.storyOwned) && liveStoryEntities().length === 0'), `released when ${label}`);
  }
}

console.log('7) a prop vehicle with another place');
{
  const ELECTION_STEP = {
    type: 'reach', place: 'southBridge', line: 'story.electionNight.line1',
    props: { vehicle: { vehicle: 'electionCar', place: 'electionCar', otherPlaces: ['electionCarSpare'] } },
  };
  const isOnSpot = spot => run(`!!storyVehicle('electionCar') && dist(storyVehicle('electionCar').x, storyVehicle('electionCar').y, STORY_PLACES.${spot}.x, STORY_PLACES.${spot}.y) < 1`);
  const builtCars = () => run("cars.filter(car => car.storyVehicleKey === 'electionCar').length");
  const startWithTaken = spots => {
    sim.reset();
    run(`var blocking = ${JSON.stringify(spots)}.map(spot => Object.assign(placeTestCar(spot), { runVehicle: true }))`);
    sim.startMission([ELECTION_STEP, SAY_IRIS]);
    tick(3);
  };
  startWithTaken([]);
  ok(run("storyVehicle('electionCar') !== null") && isOnSpot('electionCar') && builtCars() === 1, 'both free: one car, at the first spot');
  startWithTaken(['electionCar']);
  ok(isOnSpot('electionCarSpare') && builtCars() === 1, 'first taken: the car comes at the spare spot');
  startWithTaken(['electionCar', 'electionCarSpare']);
  ok(run("storyVehicle('electionCar')") === null && run('storyMission.stepState.pendingProps.length') === 1, 'both taken: no car, the prop waits');
  run('cars.splice(cars.indexOf(blocking[1]), 1)');
  tick(1);
  ok(isOnSpot('electionCarSpare') && builtCars() === 1, 'one spot free again: the car comes there');
  run('cars.splice(cars.indexOf(blocking[0]), 1)');
  tick(5);
  ok(builtCars() === 1 && run('storyMission.stepState.pendingProps.length') === 0, 'never a second car for one prop');
}

finish();
