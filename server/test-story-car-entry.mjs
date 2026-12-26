import { createChecker } from './story-runtime-test-helpers.mjs';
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

const atStand = offsetX => run(`putPlayerAtPlace('taxiStand', ${offsetX})`);
const taxiCount = () => run('cars.filter(car => car.storyOwned && car.isTaxi).length');
const offerOpen = () => run('storyOffer !== null');
const lastToast = () => sim.calls('toast').at(-1)[0];
const text = key => run(`t('${key}')`);
const quietTicks = count => {
  for (let spent = 0; spent < count; spent++) { run('player.health = 100; downT = 0; peds.length = 0'); tick(1); }
};
const prepare = ({ stars = 0, missionsOn = true } = {}) => {
  sim.reset();
  run('quitStory()');
  run(`policeOn = false; storyProgress = markStoryDone(emptyStoryProgress(), 1); missionsOn = ${missionsOn}; taxi.waitCd = 0; wanted = 0; wantedHeat = 0`);
  atStand(-200); run('tickStory()');
  atStand(30);
  run(`wanted = ${stars}; wantedHeat = ${stars ? stars + 0.9 : 0}`);
};

console.log('1) getting in with the real key action');
{
  prepare();
  run('toggleCar()');
  ok(run('player.car !== null && player.car.isTaxi && player.car.storyOwned') && offerOpen(), 'the marked taxi opens the offer at once');
  ok(run('taxi.waitCd') === 0 && run('missionsOn') === false, 'no taxi job is armed during the offer');
  run('toggleCar()'); tick(1);
  ok(!offerOpen() && run('player.car') === null && run('missionsOn') === true, 'getting out declines');
  ok(run('taxi.waitCd') === 0, 'getting out arms no job');
}

console.log('2) getting in with stars');
{
  prepare({ stars: 2 });
  run('toggleCar()'); tick(1);
  ok(!offerOpen() && lastToast() === text('story.wantedFirst'), 'no offer, and the wanted message is the last one');
  ok(taxiCount() === 0 && run('taxi.waitCd') > 150, 'the taxi is a normal one and its job waits until the message is gone');
  quietTicks(150);
  ok(run('taxi.phase') === 'idle' && lastToast() === text('story.wantedFirst'), 'no fare covers the message during its 150 ticks');
  for (let spent = 0; spent < 200 && run('taxi.phase') === 'idle'; spent++) quietTicks(1);
  ok(run('taxi.phase') === 'pickup', 'then a fare is waiting');
}

console.log('3) stars during the offer');
{
  prepare();
  run('toggleCar()'); tick(50);
  run('wanted = 1; wantedHeat = 1.9'); tick(1);
  ok(!offerOpen() && run('player.car.isTaxi') && lastToast() === text('story.wantedFirst'), 'the offer closes with the wanted message');
  ok(run('taxi.waitCd') > 150, 'the taxi job is armed');
  prepare({ stars: 1, missionsOn: false });
  run('toggleCar()'); tick(1);
  ok(run('taxi.waitCd') === 0, 'with the jobs switched off nothing is armed');
}

console.log('4) the declined taxi left on its spot');
{
  prepare();
  run('toggleCar()'); tick(20); run('toggleCar()'); tick(1);
  run("globalThis.oldTaxi = cars.find(car => car.isTaxi); oldTaxi.x = STORY_PLACES.taxiStand.x; oldTaxi.y = STORY_PLACES.taxiStand.y");
  atStand(-899); run('tickStory()');
  ok(run('cars.includes(oldTaxi)') && taxiCount() === 0, 'within 899 px the old taxi stays');
  atStand(-901); run('tickStory()');
  ok(!run('cars.includes(oldTaxi)') && taxiCount() === 1, 'past 900 px a new marked taxi takes its place');
}

console.log('5) lost spots during a mission');
{
  prepare();
  run('storyLostSpots[3] = true; startStoryMission(storyDefById(2), null)');
  atStand(-899); run('tickStory()');
  ok(run('isStoryActive() && storyLostSpots[3] === true'), 'within 899 px the spot stays lost');
  atStand(-901); run('tickStory()');
  ok(run('isStoryActive() && !storyLostSpots[3]'), 'past 900 px the spot is back although a mission runs');
  run('quitStory()');
}

console.log('6) a mission ends with the player in the taxi');
for (const outcome of ['passed', 'failed']) {
  prepare();
  run('toggleCar(); acceptStoryOffer()');
  run(`endStoryMission('${outcome}', ${outcome === 'failed' ? "'story.fail.time'" : 'null'})`);
  ok(run('player.car.isTaxi && !player.car.storyOwned') && run('taxi.waitCd') === 360, `after ${outcome} the taxi job waits for the end card`);
  quietTicks(359);
  ok(run('taxi.phase') === 'idle', 'no fare while the card is up');
  for (let spent = 0; spent < 200 && run('taxi.phase') === 'idle'; spent++) quietTicks(1);
  ok(run('taxi.phase') === 'pickup', 'then a fare is waiting');
}
for (const [label, setup, ending] of [
  ['with the jobs switched off', 'missionsOn = false', "endStoryMission('passed')"],
  ['after a quit', '', "endStoryMission('quit')"],
  ['while the player is down', '', "downT = 100; endStoryMission('failed', 'story.fail.down')"],
]) {
  prepare();
  run(`${setup}; toggleCar(); acceptStoryOffer(); ${ending}`);
  ok(run('taxi.waitCd') === 0, `no job is armed ${label}`);
}

console.log('7) a former story taxi on the stand, with the player near');
{
  prepare();
  run("toggleCar(); acceptStoryOffer(); globalThis.oldTaxi = player.car; endStoryMission('failed', 'story.fail.time'); tickStory()");
  ok(run('cars.includes(oldTaxi) && player.car === oldTaxi'), 'the taxi in use stays');
  run("removeStoryLeftoverVehicle('taxi', STORY_PLACES.taxiStand)");
  ok(run('cars.includes(oldTaxi)'), 'a driven car is never a leftover');
  run('toggleCar(); tickStory()');
  ok(run('cars.includes(oldTaxi) && storyLostSpots[3] === true') && taxiCount() === 0, 'it is not swapped in view: the spot is lost');
  atStand(-901); run('tickStory()');
  ok(!run('cars.includes(oldTaxi)') && taxiCount() === 1, 'past 900 px a new marked taxi takes its place');
}

console.log('8) a trigger taxi destroyed while the player drives another one');
{
  prepare();
  run("globalThis.ownTaxi = makeTaxi(makeParked(player.x, player.y + 200, 0)); cars.push(ownTaxi); seatTestPlayerIn(ownTaxi); taxi.waitCd = 40; storyTriggerEntities[3].entity.exploded = true; tickStory()");
  ok(run('storyLostSpots[3] === true') && run('taxi.waitCd') === 40, 'the job of the other taxi is untouched');
}

console.log('9) a job counter left over from a lost vehicle');
{
  prepare();
  run('taxi.waitCd = 100; patrol.waitCd = 100; toggleCar()');
  ok(offerOpen() && run('taxi.waitCd') === 0 && run('patrol.waitCd') === 0, 'the offer clears the counters');
  quietTicks(299);
  ok(offerOpen() && run('taxi.phase') === 'idle', 'no fare appears during the 5 seconds');
}

finish();
