import { createChecker } from './story-runtime-test-helpers.mjs';
import { ACT_3_MISSIONS, checkStoryPlayThrough, simReadyFor } from './story-act3-play-kit.mjs';
import { acceptAct3Mission, playAct3Mission } from './story-act3-driver.mjs';

const { ok, finish } = createChecker();
const FIRST_VERA_ID = 32, LAST_VERA_ID = 35;
const VERA_MISSIONS = ACT_3_MISSIONS.filter(({ id }) => id >= FIRST_VERA_ID && id <= LAST_VERA_ID);
const missionOf = id => VERA_MISSIONS.find(mission => mission.id === id);

function start(id, settings = {}) {
  const sim = simReadyFor(missionOf(id), settings);
  ok(acceptAct3Mission(sim, missionOf(id)), `mission ${id} starts`);
  return sim;
}

const goToTarget = sim => sim.run(`(() => {
  const target = storyMissionTarget();
  player.x = target.x; player.y = target.y; player.health = 100;
  if (player.car) Object.assign(player.car, { x: target.x, y: target.y, speed: 0 });
  update();
})()`);

const failureOf = sim => sim.run('isStoryActive() ? "active" : storyEnds.at(-1).reasonKey');

console.log('1) the played missions');
const playedIds = VERA_MISSIONS.map(({ id }) => id).join();
ok(playedIds === '32,33,34,35', `the played ids are ${playedIds}`);
const playWithoutStrayCoins = (sim, mission) => {
  sim.run('updateCoins = () => {}');
  return playAct3Mission(sim, mission);
};
checkStoryPlayThrough(ok, VERA_MISSIONS, playWithoutStrayCoins);

console.log('2) one mission opens the next');
for (const mission of VERA_MISSIONS) {
  const sim = simReadyFor(mission, {});
  const isOffered = () => sim.run(`availableStoryMissions(storyProgress).some(({ id }) => id === ${mission.id})`);
  ok(isOffered(), `mission ${mission.id} is offered with ${mission.after} done`);
  sim.run(`storyProgress = cleanStoryProgress({ done: storyProgress.done.filter(id => id !== ${mission.after[0]}) })`);
  ok(!isOffered(), `mission ${mission.id} is locked without ${mission.after[0]}`);
}
ok(simReadyFor(missionOf(32), {}).run('storyProgress.done.every(id => id < 27)'), 'mission 32 opens with 27 to 31 not done');

console.log('3) the phone of mission 32 does not answer to a driver');
{
  const sim = simReadyFor(missionOf(32), {});
  sim.run("putPlayerAtPlace('phoneAnonymous'); var ride = placeTestCar('phoneAnonymous'); seatTestPlayerIn(ride)");
  sim.tick(5);
  ok(sim.run('storyOffer') === null, 'no call in a car');
  sim.run("player.car = null; ride.driver = null; ride.role = 'parked'");
  sim.tick(5);
  ok(sim.run('storyOffer !== null'), 'the call comes on foot');
}
{
  const sim = start(32);
  sim.run("putPlayerAtPlace('chainPhoneOne'); var ride = placeTestCar('chainPhoneOne'); seatTestPlayerIn(ride); tickStory()");
  ok(sim.run("storyMission.stepIndex === 0 && storyMission.stepState.needKey === 'story.need.foot'"), 'a chain phone refuses a driver');
  sim.run("player.car = null; ride.driver = null; ride.role = 'parked'; tickStory()");
  ok(sim.run('storyMission.stepIndex') === 1, 'and takes the call on foot');
}

const startTail = settings => {
  const sim = start(33, settings);
  sim.run('var followed = storyVehicle("lambertiCar")');
  goToTarget(sim);
  sim.run('var meeting = [...storyMission.stepState.propPeople]');
  return sim;
};
const follow = (sim, offset, ticks) => sim.run(`(() => {
  let spent = 0;
  for (; spent < ${ticks} && storyMission && storyMission.stepIndex === 1; spent++) {
    player.x = followed.x + ${offset}; player.y = followed.y; player.health = 100;
    update();
  }
  return spent;
})()`);
const sameTwo = sim => sim.run('storyMission.stepState.propPeople.length === 2 && storyMission.stepState.propPeople.every((ped, index) => ped === meeting[index] && peds.includes(ped))');
const sayUntil = (sim, stepIndex) => sim.run(`for (let spent = 0; spent < 3000 && storyMission && storyMission.stepIndex < ${stepIndex}; spent++) update()`);
const released = sim => sim.run('meeting.every(ped => !ped.storyOwned) && liveStoryEntities().length === 0');

console.log('4) the meeting of mission 33');
for (const violence of [true, false]) {
  const sim = startTail({ violence });
  ok(sim.run('meeting.length === 2') && sameTwo(sim), 'Harlan and Krane wait during the tail');
  const ticks = follow(sim, 300, 4000);
  ok(sim.run('storyMission.stepIndex') === 2 && ticks <= 3000, `violence ${violence}: the car reaches the meeting in ${ticks} ticks`);
  ok(sameTwo(sim), 'the same two hear the first speech');
  sayUntil(sim, 3);
  ok(sim.run('storyMission.stepIndex') === 3 && sameTwo(sim), 'and the second');
  sayUntil(sim, 4);
  ok(failureOf(sim) === null && released(sim), 'released once passed');
}
{
  const sim = startTail({});
  follow(sim, 1500, 500);
  ok(failureOf(sim) === 'story.fail.lost', `losing the car fails (${failureOf(sim)})`);
  ok(released(sim), 'nobody is left after failing in the tail');
}
{
  const sim = startTail({});
  follow(sim, 300, 4000);
  sayUntil(sim, 3);
  sim.run('quitStory()');
  ok(released(sim), 'nobody is left after quitting during the last speech');
}

console.log('5) the van of mission 34');
{
  const sim = start(34);
  sim.run('var van = storyVehicle("newsVan"); player.car = null; van.driver = null');
  sim.run("var other = placeTestCar('newspaperOne'); seatTestPlayerIn(other); putPlayerAtPlace('newspaperOne'); tickStory()");
  ok(sim.run("storyMission.stepIndex === 0 && storyMission.stepState.needKey === 'story.need.vehicle'"), 'another car does not deliver');
  sim.run('seatTestPlayerIn(van)');
  goToTarget(sim);
  ok(sim.run('storyMission.stepIndex') === 1, 'the van does');
  sim.run('van.exploded = true; tickStory()');
  ok(failureOf(sim) === 'story.fail.vehicle', `losing the van fails (${failureOf(sim)})`);
}
{
  const sim = start(34);
  for (let leg = 0; leg < 5; leg++) goToTarget(sim);
  sim.run('storyMission.chase.hunterNextTry = matchElapsedFrames; update()');
  ok(sim.run('storyMission.chase.hunterCars.length') === 2, 'two hunters follow the last delivery');
  goToTarget(sim);
  ok(sim.run('storyMission.step.type') === 'say', 'six stops lead to Vera');
  const hunters = sim.run(`(() => {
    let most = 0;
    for (let spent = 0; spent < 200 && storyMission && storyMission.step.type === 'say'; spent++) {
      update();
      most = Math.max(most, cars.filter(car => car.storyDrive && car.storyDrive.mode === 'hunt').length);
    }
    return most;
  })()`);
  ok(hunters === 0, 'no hunter during the speech');
}

console.log('6) picking up Vera in mission 35');
{
  const sim = start(35);
  sim.run('var vera = peds.find(ped => ped.storyOwned)');
  sim.run("var bike = makeMoto(makeParked(STORY_PLACES.veraHideout.x, STORY_PLACES.veraHideout.y, 0)); cars.push(bike); seatTestPlayerIn(bike); tickStory()");
  ok(sim.run("storyMission.stepIndex === 0 && storyMission.stepState.needKey === 'story.need.anyCar' && peds.includes(vera)"), 'a bike does not take her');
  sim.run("cars.splice(cars.indexOf(bike), 1); player.car = null; seatTestPlayerIn(placeTestCar('veraHideout')); tickStory()");
  ok(sim.run('storyMission.stepIndex === 1 && !peds.includes(vera)'), 'a car does, and she leaves the street');
  ok(sim.run('!peds.some(ped => ped.storyOwned)'), 'nobody stands in for her afterwards');
}

finish();
