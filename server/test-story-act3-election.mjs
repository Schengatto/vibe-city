import { createChecker } from './story-runtime-test-helpers.mjs';
import { ACT_3_MISSIONS, checkStoryPlayThrough, simReadyFor } from './story-act3-play-kit.mjs';
import { acceptAct3Mission } from './story-act3-driver.mjs';
import { acceptOpenOffer, openPersonOffer } from './story-act1-driver.mjs';

const { ok, finish } = createChecker();
const ELECTION = ACT_3_MISSIONS.find(({ id }) => id === 39);
const ALL_BRIDGES = '718,729,739';

const ELECTION_HELPERS = `
  var electionStars = [], electionHunters = 0;
  var huntingCars = () => cars.filter(car => car.storyDrive);
  var blockerCars = () => Object.values(storyMission.roadblocks || {}).flat().filter(Boolean);
  var closedBridges = () => [...storyClosedEdges()].join();
  var electionTick = () => {
    player.health = 100;
    update();
    if (!storyMission) return;
    electionStars.push(wanted);
    electionHunters = Math.max(electionHunters, huntingCars().length);
  };
  var holdElection = (ticks, enough = () => false) => {
    for (let tick = 0; tick < ticks && storyMission && !enough(); tick++) electionTick();
  };
  var driveThroughGoal = () => {
    const goal = storyPlace(storyMission.step.place);
    Object.assign(player.car, { x: goal.x, y: goal.y, speed: 3 });
    player.x = goal.x; player.y = goal.y;
    electionTick();
  };
  var isLetGo = car => STORY_ENTITY_FLAGS.every(flag => !car[flag])
    && (!cars.includes(car) || (car.driver !== 'crook' && car.role !== 'getaway'));
`;

function startElection(sim) {
  sim.run(ELECTION_HELPERS);
  sim.run('updateCoins = () => {}');
  ok(acceptAct3Mission(sim, ELECTION), 'mission 39 starts');
  return sim;
}

const settleChase = sim => sim.run('policeOn ? holdElection(90) : holdElection(900, () => huntingCars().length === 2)');
const rememberStoryCars = sim => sim.run('var leftovers = [...blockerCars(), ...huntingCars()]');
const nothingLeft = sim => sim.run(`closedBridges() === '' && liveStoryEntities().length === 0 && huntingCars().length === 0
  && leftovers.every(isLetGo) && wanted === 0`);

function playElection(sim) {
  startElection(sim);
  const police = sim.run('policeOn');
  ok(sim.run('wanted') === (police ? 5 : 0), `${sim.run('wanted')} stars as the first leg starts`);
  sim.run("seatTestPlayerIn(storyVehicle('electionCar'))");
  settleChase(sim);
  sim.run('var firstBlockers = blockerCars()');
  ok(sim.run('firstBlockers.length === 12 && closedBridges()') === ALL_BRIDGES, 'three bridges are shut in the first leg');
  sim.run('driveThroughGoal()');
  ok(sim.run('storyMission.stepIndex === 1 && player.car.speed >= STORY_STOP_SPEED'), 'the south bridge counts without stopping');
  sim.run('holdElection(60)');
  ok(sim.run('closedBridges()') === ALL_BRIDGES
    && sim.run('blockerCars().length === 12 && blockerCars().every((car, index) => car === firstBlockers[index])'), 'the same cars shut them in the second');
  rememberStoryCars(sim);
  sim.run('driveThroughGoal()');
  ok(sim.run('storyMission === null && player.car.speed >= STORY_STOP_SPEED'), 'the goal counts without stopping');
  ok(sim.run(`electionStars.every(stars => stars === ${police ? 5 : 0})`), `${police ? 5 : 0} stars on every tick`);
  ok(sim.run('electionHunters') === (police ? 0 : 2), `${sim.run('electionHunters')} hunters`);
  ok(nothingLeft(sim), 'passed: bridges open, nothing held, no stars');
  return sim.run('storyEnds.at(-1)');
}

console.log('1) the played mission');
checkStoryPlayThrough(ok, [ELECTION], playElection);

console.log('2) the spare spot, and the loss of the car');
{
  const sim = simReadyFor(ELECTION, {});
  sim.run("placeTestCar('electionCar').runVehicle = true");
  startElection(sim);
  sim.run("var spider = storyVehicle('electionCar'), spare = STORY_PLACES.electionCarSpare");
  ok(sim.run('!!spider && dist(spider.x, spider.y, spare.x, spare.y) < 1'), 'the first spot is taken: the car comes at the spare one');
  sim.run('if (spider) spider.exploded = true; holdElection(5)');
  ok(sim.run('storyMission !== null && storyMission.stepIndex === 0'), 'its loss does not fail the mission');
  sim.run("seatTestPlayerIn(placeTestCar('veraElection')); driveThroughGoal(); driveThroughGoal()");
  ok(sim.run("storyMission === null && storyEnds.at(-1).outcome === 'passed'"), 'any other car finishes it');
}

const ENDINGS = {
  failed: 'downT = 1; tickStory(); downT = 0',
  abandoned: "endStoryMission('abandoned', 'story.fail.abandoned')",
  quit: 'quitStory()',
};

console.log('3) nothing is left however it ends');
for (const police of [true, false]) {
  const sim = simReadyFor(ELECTION, { police });
  const progress = sim.run('JSON.stringify(storyProgress)');
  for (const [outcome, end] of Object.entries(ENDINGS)) {
    sim.reset();
    sim.run(`storyProgress = cleanStoryProgress(${progress}); wanted = 0; updateStars()`);
    startElection(sim);
    settleChase(sim);
    rememberStoryCars(sim);
    const held = police ? sim.run('wanted === 5 && leftovers.length === 12') : sim.run('wanted === 0 && leftovers.length === 14');
    ok(held, `police ${police ? 'on' : 'off'}: roadblocks and ${police ? 'stars' : 'hunters'} before it ends`);
    sim.run(end);
    ok(sim.run('storyMission === null') && nothingLeft(sim), `${outcome}: bridges open, nothing held, no stars`);
  }
}

console.log('4) it needs both 35 and 37');
for (const missing of [35, 37]) {
  const sim = simReadyFor(ELECTION, {});
  const isShown = () => sim.run('storyTriggerSpots().some(spot => spot.id === 39)');
  ok(isShown(), 'shown with both done');
  sim.run(`storyProgress = cleanStoryProgress({ done: storyProgress.done.filter(id => id !== ${missing}) }); storyResetTriggers()`);
  ok(!isShown() && !acceptAct3Mission(sim, ELECTION), `locked without ${missing}`);
}

console.log('5) a star of one\'s own comes back');
{
  const sim = simReadyFor(ELECTION, {});
  sim.run(ELECTION_HELPERS);
  sim.run('updateCoins = () => {}');
  ok(openPersonOffer(sim, ELECTION.id), 'the offer is open with no star');
  sim.run('wanted = 1; wantedHeat = 1.5; updateStars()');
  ok(acceptOpenOffer(sim) && sim.run('wanted') === 5, 'accepted with one star of one\'s own: 5 during the mission');
  sim.run("seatTestPlayerIn(storyVehicle('electionCar')); driveThroughGoal(); driveThroughGoal()");
  ok(sim.run("storyMission === null && storyEnds.at(-1).outcome === 'passed' && wanted === 1"), `${sim.run('wanted')} star after it passed`);
}

finish();
