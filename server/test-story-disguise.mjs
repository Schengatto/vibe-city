import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim, loadCarEntry } from './story-ui-test-helpers.mjs';

const { ok, finish } = createChecker();

const SHIFT_HELPERS = `
  var SHIFT = STORY_MISSIONS.find(def => def.key === 'doubleShift');
  var car = null;
  var startShift = () => {
    resetStoryTest();
    car = storyBuildVehicle('patrolDouble', STORY_PLACES.patrolDouble);
    cars.push(car);
    seatTestPlayerIn(car);
    startStoryMission(SHIFT, car);
  };
  var driveTo = placeKey => {
    Object.assign(car, { x: STORY_PLACES[placeKey].x, y: STORY_PLACES[placeKey].y, speed: 0 });
    player.x = car.x; player.y = car.y;
    tickStory();
  };
  var getOut = () => { player.car = null; car.driver = null; car.role = 'parked'; player.y += 60; tickStory(); };
  var hit = impact => { matchElapsedFrames += 100; storyVehicleImpact(player.car, impact); };
  var commitCrime = () => { wanted = 1; wantedHeat = 1; tickStory(); };
  var loseThePolice = () => { wanted = 0; wantedHeat = 0; crimeCd = 0; tickStory(); };
  var isOnStep = index => !!storyMission && storyMission.stepIndex === index;
  var isBlownLineShown = () => storyMissionLine() === t('story.line.coverBlown');
`;

function createShiftSim(settings) {
  const sim = createUiSim(settings);
  loadCarEntry(sim);
  sim.run(SHIFT_HELPERS);
  return sim;
}

const sim = createShiftSim();
const { run } = sim;
const stars = () => run('wanted');

console.log('1) getting into the patrol car');
{
  run('resetStoryTest(); storyProgress = cleanStoryProgress({ done: Array.from({ length: 36 }, (_, index) => index + 1) })');
  run("putPlayerAtPlace('patrolDouble', -300)");
  sim.tick(1);
  run('var parked = cars.find(other => other.storyVehicleKey === "patrolDouble"); player.x = parked.x; player.y = parked.y + 30; toggleCar()');
  sim.tick(300);
  ok(run('isStoryActive() && storyMission.def.id === 38 && player.car === parked'), 'the mission starts at the wheel');
  ok(stars() === 0 && run('!storyMission.coverBlown && !patrolActive()'), 'with no stars and no patrol job');
}

console.log('2) what blows the cover');
run('startShift(); hit(2.4)');
ok(stars() === 0 && !run('storyMission.coverBlown'), 'an impact of 2.4 keeps the cover');
run('hit(2.5)');
ok(stars() === 3 && run('storyMission.coverBlown'), 'an impact of 2.5 gives 3 stars');
run('startShift(); getOut()');
ok(stars() === 3, 'leaving the car gives 3 stars');
run('startShift(); var other = placeTestCar("patrolDouble"); seatTestPlayerIn(other); tickStory()');
ok(stars() === 3, 'another car is not the patrol car');
run('startShift(); commitCrime()');
ok(stars() === 3, 'a crime with 1 star brings them to 3');

console.log('3) only once per mission');
run('startShift(); hit(3); loseThePolice(); hit(5); getOut()');
ok(stars() === 0, 'no second set of stars on the same step');
run('startShift(); hit(3); loseThePolice(); driveTo("prisonerCell"); hit(5)');
ok(run('isOnStep(1)') && stars() === 0, 'nor on the next step');
run('startShift(); driveTo("prisonerCell"); hit(3)');
ok(run('isOnStep(1)') && stars() === 3, 'a cover kept on the first step can be blown on the second');

console.log('4) the cells do not open to a wanted car');
run('startShift(); hit(3); driveTo("prisonerCell")');
ok(run("isOnStep(0) && storyMission.stepState.needKey === 'story.need.calm'"), 'not with stars');
run('loseThePolice(); driveTo("prisonerCell")');
ok(run('isOnStep(1)'), 'open without');

console.log('5) the line');
run('startShift()');
ok(!run('isBlownLineShown()'), 'no warning before the cover is blown');
run('hit(3)');
ok(run('isBlownLineShown()'), `it comes with the stars ("${run('storyMissionLine()')}")`);
run('loseThePolice()');
ok(!run('isBlownLineShown()'), 'and goes when they are lost');
run('commitCrime()');
ok(run('isBlownLineShown()'), 'it is back while the player has stars again');

console.log('6) the stars after the mission');
run('startShift(); hit(3); quitStory()');
ok(stars() === 0, 'stars given from 0 are gone');
run('startShift(); wanted = 1; wantedHeat = 1; hit(3)');
ok(stars() === 3, 'the cover adds to a crime');
run("endStoryMission('abandoned', 'story.fail.abandoned')");
ok(stars() === 1, 'and only the star of the crime stays');

console.log('7) police off');
{
  const quiet = createShiftSim({ police: false });
  quiet.run('startShift(); hit(3); getOut()');
  ok(quiet.run('wanted') === 0 && quiet.run('isStoryActive() && storyMission.coverBlown'), 'nothing happens to the player');
  ok(!quiet.run('isBlownLineShown()'), 'and no warning is shown');
}

console.log('8) hits and disguise on one step');
{
  const step = {
    type: 'reach', place: 'prisonerCell', vehicle: 'patrolDouble', line: 'story.doubleShift.line1',
    hits: { impact: 2, allowed: 2 }, disguise: { impact: 3, stars: 3 },
  };
  run('resetStoryTest()');
  sim.startMission([step], { vehicleKey: 'patrolDouble', carPlace: 'patrolDouble' });
  run('car = storyVehicle("patrolDouble"); seatTestPlayerIn(car); hit(2.2)');
  ok(run('storyMission.hitCount') === 1 && stars() === 0, 'a light hit is counted and keeps the cover');
  ok(run('storyMissionLine()').includes('1/2'), `the line counts it ("${run('storyMissionLine()')}")`);
  run('hit(3)');
  ok(run('storyMission.hitCount') === 2 && stars() === 3 && run('isBlownLineShown()'), 'a hard one is counted and blows the cover');
  run('loseThePolice()');
  ok(run('storyMissionLine()').includes('2/2'), 'the count is back once the stars are lost');
}

finish();
