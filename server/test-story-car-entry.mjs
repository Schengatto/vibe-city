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

finish();
