import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
const { ok, finish } = createChecker();
const sim = createUiSim();
const { run, tick } = sim;
const atStand = offsetX => run(`putPlayerAtPlace('taxiStand', ${offsetX})`);
const check = () => run('tickStoryTriggers()');
const taxiCount = () => run('cars.filter(car => car.storyOwned && car.isTaxi).length');
const offerOpen = () => run('storyOffer !== null');
const toasts = () => sim.calls('toast').filter(args => args[0] === run("t('story.wantedFirst')")).length;
const prepare = (missionsOn = true) => {
  sim.reset();
  run(`storyProgress = markStoryDone(emptyStoryProgress(), 1); missionsOn = ${missionsOn}`);
  atStand(-200); check();
  atStand(10);
};
const enterTaxi = () => {
  run("seatTestPlayerIn(cars.find(car => car.storyOwned && car.isTaxi)); gameEvents.emit('vehicle:enter', { vehicleKind: 'taxi' })");
  return run('player.car');
};
const leaveCar = () => run("player.car.driver = null; player.car.role = 'parked'; player.car = null");

console.log('1) the trigger car appears, goes and is replaced');
{
  sim.reset();
  run('storyProgress = markStoryDone(emptyStoryProgress(), 1)');
  atStand(-1401); check();
  ok(taxiCount() === 0, 'no taxi at 1401 px');
  atStand(-1399); check();
  ok(taxiCount() === 1 && run("storyTriggerEntities[3].entity.storyVehicleKey === undefined"), 'a taxi appears at 1399 px');
  atStand(-1999); check();
  ok(taxiCount() === 1, 'the taxi stays at 1999 px');
  atStand(-2001); check();
  ok(taxiCount() === 0 && run('cars.every(car => !car.storyOwned)'), 'the taxi is removed past 2000 px');
  run("globalThis.blocker = placeTestCar('taxiStand'); blocker.runVehicle = true");
  atStand(-300); check();
  ok(taxiCount() === 0, 'a blocked spot spawns nothing');
  run('blocker.y += 200'); check();
  ok(taxiCount() === 1, 'it spawns once the blocker is moved');
  run('storyTriggerEntities[3].entity.exploded = true'); check();
  run('cars.splice(cars.findIndex(car => car.exploded), 1)');
  ok(taxiCount() === 0, 'a destroyed taxi is no trigger any more');
  atStand(-800); check(); atStand(-899); check();
  ok(taxiCount() === 0, 'it does not come back within 899 px');
  atStand(-901); check(); atStand(-800); check();
  ok(taxiCount() === 1, 'it is back after the player was more than 900 px away');
}

console.log('2) getting in opens a timed offer');
{
  prepare();
  const frame = run('matchElapsedFrames');
  const car = enterTaxi();
  ok(offerOpen() && run(`storyOffer.car === player.car && storyOffer.def.id === 3 && storyOffer.acceptFrame === ${frame} + 300`), 'entering the taxi opens the offer with acceptFrame 300 ticks ahead');
  ok(run('storyOffer.savedMissionsOn === true && missionsOn === false'), 'the jobs switch is held off and its value is kept');
  ok(!run("$('#phoneCall').classes.has('hidden')") && run("$('#phoneCallActions').classes.has('hidden')"), 'the panel shows the offer without buttons');
  tick(200);
  ok(offerOpen() && !run('isStoryActive()') && run('taxi.phase === "idle"') && !run('taxiActive()'), 'no taxi job starts during the 5 seconds');
  const saved = run('autosaveFreePlay()');
  ok(saved === true && !run("store.get('save', null).story.done.includes(3)"), 'an autosave during the 5 seconds stores the mission as available');
  tick(99);
  ok(offerOpen() && !run('isStoryActive()'), '299 ticks in the car start no mission');
  tick(1);
  ok(run('isStoryActive() && storyMission.def.id === 3 && storyMission.savedMissionsOn === true'), '300 ticks start mission 3 and it remembers the true value');
  ok(run('storyMission.vehicles.taxi === player.car && player.car.storyOwned === true') && run('missionsOn === false && storyOffer === null'), 'the taxi is the mission vehicle and the offer is closed');
  ok(run('Object.keys(storyTriggerEntities).length === 0') && run("peds.every(ped => ped.who !== 'sal')"), 'starting mission 3 turns mission 2 off');
  run('quitStory()');
}

console.log('3) leaving the car declines');
{
  prepare();
  enterTaxi(); tick(100);
  leaveCar(); tick(1);
  ok(!offerOpen() && !run('isStoryActive()') && run('missionsOn === true'), 'leaving at 100 ticks declines and gives the jobs switch back');
  ok(run('cars.some(car => car.isTaxi && !car.storyOwned && car.driver === null)') && taxiCount() === 0, 'the taxi is a normal car');
  tick(400);
  ok(!run('isStoryActive()') && !offerOpen(), 'no mission starts later');
  ok(run('storyBlockedSpot && storyBlockedSpot.id === 3'), 'the spot is blocked until the player walks away');
}

console.log('4) the jobs switch comes back whatever the ending');
for (const startValue of [true, false]) {
  for (const ending of ['decline', 'passed', 'failed', 'abandoned', 'quit', 'failedStart']) {
    prepare(startValue);
    enterTaxi();
    if (ending === 'decline') leaveCar();
    if (ending === 'failedStart') { run('globalThis.realAvailable = isStoryAvailable; isStoryAvailable = () => false; acceptStoryOffer(); isStoryAvailable = realAvailable'); }
    if (['passed', 'failed', 'abandoned'].includes(ending)) { tick(300); run(`endStoryMission('${ending}', ${ending === 'failed' ? "'story.fail.time'" : 'null'})`); }
    if (ending === 'quit') run('quitStory()');
    if (ending === 'decline') tick(1);
    ok(run('missionsOn') === startValue && !run('isStoryBusy()'), `missionsOn stays ${startValue} after ${ending}`);
    if (run('player.car')) leaveCar(); run('quitStory()');
  }
}

console.log('5) stars');
{
  prepare(); run('wanted = 2');
  const before = toasts();
  enterTaxi();
  ok(!offerOpen() && toasts() === before + 1 && run('missionsOn === true'), 'with stars: a toast, no offer and the jobs switch untouched');
  ok(run('cars.some(car => car === player.car && !car.storyOwned)') && taxiCount() === 0, 'the taxi is a normal car at once');
  run('wanted = 0'); leaveCar();
}

console.log('6) a quit and a match end leave nothing');
{
  prepare(false);
  enterTaxi();
  run('quitStory()');
  ok(run('missionsOn === false') && !offerOpen() && run('Object.keys(storyTriggerEntities).length === 0'), 'quitStory with an open offer restores the value');
  ok(run('player.car !== null && !player.car.storyOwned'), 'the car under the player stays as a normal car');
  leaveCar(); run('missionsOn = true');
  prepare();
  run('started = false'); check(); run('started = true');
  ok(taxiCount() === 0 && run('Object.keys(storyTriggerEntities).length === 0'), 'a match end removes the trigger car');
}

console.log('7) missions 2 and 3 both stand after mission 1');
{
  sim.reset();
  run('storyProgress = markStoryDone(emptyStoryProgress(), 1)');
  ok(run('storyTriggerSpots().map(spot => spot.id).join()') === '2,3', 'missions 2 and 3 are both available after 1');
  run('quitStory()');
}

finish();
