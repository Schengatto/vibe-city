import { createChecker } from './story-runtime-test-helpers.mjs';
import { ACT_3_MISSIONS, checkStoryPlayThrough, simReadyFor } from './story-act3-play-kit.mjs';
import { acceptAct3Mission, playAct3Mission } from './story-act3-driver.mjs';
import { driveAct2Step } from './story-act2-driver.mjs';
import { playStoryToEnd } from './story-act1-driver.mjs';
import { FIRE_SANDBOX_HELPERS } from './story-fire-test-helpers.mjs';

const { ok, finish } = createChecker();
const HARLAN_IDS = [36, 37, 38];
const HARLAN_MISSIONS = ACT_3_MISSIONS.filter(({ id }) => HARLAN_IDS.includes(id));
const missionOf = id => HARLAN_MISSIONS.find(mission => mission.id === id);
const FLEEING_PLACES = ['fleeingCarOne', 'fleeingCarTwo', 'fleeingCarThree'];

const HARLAN_HELPERS = `
  var standAt = (placeKey, offset = 0) => { putPlayerAtPlace(placeKey, offset); player.health = 100; tickStory(); };
  var takeTheVan = () => { tickStory(); seatTestPlayerIn(storyVehicle('evidenceVan')); tickStory(); };
  var burnTheVan = () => {
    const van = storyVehicle('evidenceVan');
    Object.assign(van, { x: STORY_PLACES.burnLot.x, y: STORY_PLACES.burnLot.y, speed: 0 });
    player.x = van.x; player.y = van.y; tickStory();
    player.car = null; van.driver = null; van.role = 'parked';
    player.x = van.x + 100; tickStory();
    return van;
  };
  var finishBurning = van => {
    for (let spent = 0; spent < 300 && cars.includes(van); spent++) { matchElapsedFrames++; tickStory(); updateBurningCars(); }
    tickStory();
  };
  var storyVeras = () => peds.filter(ped => ped.who === 'vera' && ped.storyOwned);
  var fleeingCarCount = () => cars.filter(car => car.role === 'getaway').length;
  var leftovers = () => [
    [...cars, ...peds].filter(entity => STORY_ENTITY_FLAGS.some(flag => entity[flag])).length,
    peds.filter(ped => ped.role === 'story').length,
    fires.length + cars.filter(car => car.burning).length,
    wanted,
  ].join();
`;

function start(id, settings = {}) {
  const sim = simReadyFor(missionOf(id), settings);
  ok(acceptAct3Mission(sim, missionOf(id)), `mission ${id} starts`);
  sim.run(FIRE_SANDBOX_HELPERS);
  sim.run(HARLAN_HELPERS);
  return sim;
}

console.log('1) the played missions');
const playedIds = HARLAN_MISSIONS.map(({ id }) => id).join();
ok(playedIds === '36,37,38', `the played ids are ${playedIds}`);
const playWithoutStrayCoins = (sim, mission) => {
  sim.run('updateCoins = () => {}');
  return playAct3Mission(sim, mission);
};
checkStoryPlayThrough(ok, HARLAN_MISSIONS, playWithoutStrayCoins);

console.log('2) what opens what');
for (const mission of HARLAN_MISSIONS) {
  const sim = simReadyFor(mission, {});
  const isOffered = () => sim.run(`availableStoryMissions(storyProgress).some(({ id }) => id === ${mission.id})`);
  ok(sim.run('storyProgress.done.every(id => id < 32 || id > 35)') && isOffered(), `mission ${mission.id} is offered before 32 to 35`);
  sim.run(`storyProgress = cleanStoryProgress({ done: storyProgress.done.filter(id => id !== ${mission.after[0]}) })`);
  ok(!isOffered(), `mission ${mission.id} is locked without ${mission.after[0]}`);
}
{
  const sim = simReadyFor(missionOf(38), {});
  sim.run('storyProgress = markStoryDone(storyProgress, 37)');
  ok(sim.run('availableStoryMissions(storyProgress).some(({ id }) => id === 38)'), 'mission 38 is offered after 37 too');
  const completeWithout = id => sim.run(`isStoryActComplete(cleanStoryProgress({
    done: STORY_MISSIONS.filter(mission => mission.act === 3 && mission.id !== ${id}).map(mission => mission.id),
  }), 3)`);
  ok(completeWithout(38), 'Act 3 is complete without mission 38');
  ok(!completeWithout(37), 'and not without mission 37');
}

const STOPPERS = {
  true: sim => sim.run('disableFleeingCar()'),
  false: sim => sim.run(`(() => {
    const rammer = makeParked(player.x, player.y, 0);
    cars.push(rammer);
    for (let rams = 0; rams < 200 && !getawayDisabled(fleeingNow()); rams++) ramFleeingCarOnce(rammer);
    rammer.driver = null; rammer.role = 'parked';
  })()`),
};

console.log('3) the three cars of mission 36');
for (const violence of [true, false]) {
  const sim = start(36, { violence });
  FLEEING_PLACES.forEach((placeKey, index) => {
    const before = sim.run('fleeingCarCount()');
    sim.run(`standAt('${placeKey}', 1101)`);
    ok(sim.run(`storyMission.stepIndex === ${index * 2} && !storyFleeingCar()`) && sim.run('fleeingCarCount()') === before, `car ${index + 1} does not start at 1101 px`);
    sim.run(`standAt('${placeKey}', 1099); tickStory()`);
    ok(sim.run(`storyMission.stepIndex === ${index * 2 + 1} && !!storyFleeingCar()`), `car ${index + 1} starts within 1100 px`);
    STOPPERS[violence](sim);
    ok(sim.run('getawayDisabled(fleeingNow()) && storyMission.step.type === "stopCar"'), `car ${index + 1} is disabled ${violence ? 'by damage' : 'by ramming'}`);
    sim.run('holdFleeingCarStill(); standBesideFleeingCar(); dragOutGetawayDriver(); tickStory()');
    ok(sim.run(`storyMission.stepIndex === ${index * 2 + 2}`), `car ${index + 1} is stopped`);
  });
  ok(sim.run("storyMission.step.type === 'say' && storyMission.step.who === 'harlan'"), 'then Harlan speaks');
}

const veraCount = sim => sim.run('storyVeras().length');
function reachVera(settings) {
  const sim = start(37, settings);
  sim.run('takeTheVan()');
  ok(sim.run('wanted') === (settings.police ? 2 : 0), `${sim.run('wanted')} stars from the van with police ${settings.police ? 'on' : 'off'}`);
  ok(veraCount(sim) === 0, 'Vera is not there yet');
  sim.run('finishBurning(burnTheVan())');
  ok(sim.run('storyMission.stepIndex === 3') && veraCount(sim) === 1, 'Vera waits at the hideout');
  sim.run('var vera = storyVeras()[0]');
  return sim;
}
const isVeraReleased = sim => sim.run("!isStoryActive() && !vera.storyOwned && (!peds.includes(vera) || vera.role === 'civ') && liveStoryEntities().length === 0");

console.log('4) Vera in mission 37');
for (const police of [true, false]) {
  const sim = reachVera({ police });
  sim.run("standAt('veraHideout')");
  ok(sim.run('storyMission.stepIndex === 4') && veraCount(sim) === 1, 'she is still there for the speech');
  sim.run('for (let spent = 0; spent < 3000 && storyMission; spent++) { matchElapsedFrames++; tickStory(); }');
  ok(sim.run('storyEnds.at(-1).outcome === "passed"') && isVeraReleased(sim), 'released once passed');
}
for (const [name, end] of [['failed', 'downT = 1; tickStory(); downT = 0'], ['quit', 'quitStory()']]) {
  const sim = reachVera({ police: true });
  sim.run(end);
  ok(isVeraReleased(sim), `released once ${name}`);
}

const ENDS = {
  passed: sim => playStoryToEnd(sim, { driveStep: driveAct2Step }),
  failed: sim => sim.run('downT = 1; tickStory(); downT = 0'),
  left: sim => sim.run("endStoryMission('abandoned', 'story.fail.abandoned')"),
  quit: sim => sim.run('quitStory()'),
};
const MIDDLES = {
  36: "standAt('fleeingCarOne', 1099); tickStory()",
  37: 'takeTheVan(); burnTheVan()',
  38: "standAt('prisonerCell'); storyVehicleImpact(player.car, 3)",
};
const HELD = {
  36: '!!storyFleeingCar()',
  37: "wanted === 2 && storyVehicle('evidenceVan').burning",
  38: 'storyMission.stepIndex === 1 && wanted === 3',
};

console.log('5) nothing is left behind');
for (const id of HARLAN_IDS) {
  for (const [name, end] of Object.entries(ENDS)) {
    const sim = start(id);
    sim.run(MIDDLES[id]);
    ok(sim.run(HELD[id]), `mission ${id} holds its actors before ${name}`);
    end(sim);
    ok(sim.run('!isStoryActive()') && sim.run('leftovers()') === '0,0,0,0', `mission ${id} ${name}: flags, roles, fires, stars ${sim.run('leftovers()')}`);
  }
}

finish();
