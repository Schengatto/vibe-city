import { readFileSync } from 'node:fs';
import { createChecker, createRuntimeSim, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run, tick } = sim;
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const WITH_PERSON = { ...REACH_MILO, props: { person: { who: 'wounded', place: 'woundedMan' } } };
const WITH_FIRES = { ...REACH_MILO, props: { fires: ['fireOne', 'fireTwo'] } };
const WITH_VEHICLE = { ...REACH_MILO, props: { vehicle: { vehicle: 'taxi', place: 'taxiStand' } } };
const ownedCount = () => run('liveStoryEntities().length');

console.log('1) spawning');
{
  sim.reset();
  sim.startMission([WITH_PERSON]);
  ok(ownedCount() === 1 && run("peds.some(p => p.storyOwned && p.who === 'wounded' && p.role === 'story')"), 'a step person spawns as a story ped');
  ok(run("Math.round(peds[0].x) === STORY_PLACES.woundedMan.x"), 'the person stands on the place');

  sim.reset();
  run("placeTestCar('woundedMan').runVehicle = true");
  ok(sim.startMission([WITH_PERSON]) === true && run('peds.length') === 0, 'a person spot blocked by a car spawns nothing');
  run('cars.length = 0');
  tick(1);
  ok(run('peds.filter(p => p.storyOwned).length') === 1, 'the person is spawned on a later tick once the spot is free');

  sim.reset();
  run("placeTestCar('taxiStand').runVehicle = true");
  sim.startMission([WITH_VEHICLE]);
  ok(run("storyVehicle('taxi')") === null, 'a blocked vehicle spot gives no vehicle');
  run('cars.length = 0');
  tick(1);
  ok(run("storyVehicle('taxi') !== null && storyVehicle('taxi').isTaxi === true"), 'the vehicle appears after the spot frees');
  sim.reset();
  ok(run("storyVehicle('taxi')") === null, 'with no mission storyVehicle is null');
  ok(run("spawnStoryVehicle('taxi', 'taxiStand')") === null && run("spawnStoryPerson('wounded', 'woundedMan')") === null, 'with no mission nothing spawns');

  sim.reset();
  sim.startMission([WITH_FIRES]);
  ok(run('fires.filter(f => f.storyOwned).length') === 2, 'step fires are spawned as owned fires');
}

console.log('2) story people stand still and face the player');
{
  sim.reset();
  sim.startMission([WITH_PERSON]);
  run("player.x = peds[0].x + 100; player.y = peds[0].y; peds[0].walk = 1; peds[0].speed = 2; peds[0].facing = 3");
  tick(1);
  ok(run('peds[0].walk === 0 && peds[0].speed === 0'), 'a story person does not walk');
  ok(Math.abs(run('peds[0].facing - Math.atan2(player.y - peds[0].y, player.x - peds[0].x)')) < 0.01 && run('peds[0].facing') !== 3, 'a story person faces the player');
}

console.log('3) population keeps owned entities when the player is far');
{
  sim.reset();
  sim.startMission([WITH_PERSON, REACH_MILO], { vehicleKey: 'taxi', carPlace: 'taxiStand' });
  run("player.x = 0; player.y = 0");
  tick(5);
  ok(run('peds.some(p => p.storyOwned)') && run('cars.some(c => c.storyOwned)'), 'owned ped and car survive 5 ticks far away');
}

console.log('4) gifted wanted level');
{
  sim.reset();
  sim.startMission([{ type: 'loseCops', stars: 2, line: 'story.firstRing.line1' }, SAY_IRIS]);
  run("endStoryMission('failed', 'story.fail.time')");
  ok(run('wanted') === 0 && run('wantedHeat') === 0 && run('crimeCd') === 0, 'gifted stars are cleared at the end');

  sim.reset();
  sim.startMission([{ type: 'loseCops', stars: 2, line: 'story.firstRing.line1' }, SAY_IRIS]);
  run('wanted = 4; wantedHeat = 4.2');
  run("endStoryMission('abandoned')");
  ok(run('wanted') === 4, 'stars raised further by the player stay');

  sim.reset();
  sim.startMission([{ type: 'loseCops', stars: 2, line: 'story.firstRing.line1' }, { ...SAY_IRIS, text: 'story.firstRing.say3' }]);
  run('wanted = 0; wantedHeat = 0; crimeCd = 0');
  tick(1);
  run('wanted = 1; wantedHeat = 1.2; crimeCd = 300');
  run("endStoryMission('passed')");
  ok(run('wanted') === 1, 'a star earned by the own crime after the gift was lost stays');

  sim.reset();
  run('wanted = 3; wantedHeat = 3.2');
  sim.startMission([{ type: 'loseCops', stars: 2, line: 'story.firstRing.line1' }, SAY_IRIS]);
  ok(run('wanted') === 3, 'raiseStoryWanted never lowers the level');
  run("endStoryMission('passed')");
  ok(run('wanted') === 3, 'a level the player already had is not cleared');

  const quiet = createRuntimeSim({ police: false });
  quiet.reset();
  quiet.startMission([{ type: 'loseCops', stars: 2, line: 'story.firstRing.line1' }]);
  ok(quiet.run('wanted') === 0 && quiet.run('wantedChanges.length') === 0, 'with the police off nothing is raised');
}

console.log('5) stars the player already had');
{
  const giveFromOwn = (own, ...given) => {
    sim.reset();
    run(`wanted = ${own}; wantedHeat = ${own ? own + 0.5 : 0}; crimeCd = 0`);
    sim.startMission([REACH_MILO]);
    given.forEach(stars => run(`raiseStoryWanted(${stars})`));
  };
  const levelAfterPassed = () => {
    run("endStoryMission('passed')");
    return run('wanted');
  };

  giveFromOwn(0, 5);
  ok(run('wanted') === 5 && levelAfterPassed() === 0, 'with no star of one\'s own none is left');
  giveFromOwn(1, 5);
  ok(run('wanted') === 5 && levelAfterPassed() === 1, 'one star of one\'s own is left after 5 given');
  ok(run('wantedHeat') === 1.5 && run('crimeCd') === 0 && run('wantedChanges.at(-1).from === 5 && wantedChanges.at(-1).to === 1'), 'with its heat, no cooldown and the change told');
  giveFromOwn(1, 2, 5);
  ok(levelAfterPassed() === 1, 'a second gift does not turn the first one into the player\'s own');
  giveFromOwn(1, 2);
  run('wanted = 4; wantedHeat = 4.2');
  ok(levelAfterPassed() === 4, 'more stars than given stay');
  giveFromOwn(1, 5);
  run('wanted = 0; wantedHeat = 0; crimeCd = 0');
  tick(1);
  run('raiseStoryWanted(5)');
  ok(run('wanted') === 5 && levelAfterPassed() === 0, 'after all are lost the old star does not come back');
  giveFromOwn(3, 5);
  run('wanted = 2; wantedHeat = 2.2; crimeCd = 7; wantedChanges.length = 0');
  ok(levelAfterPassed() === 2, 'the end of a mission never raises the stars');
  ok(run('wantedHeat') === 2.2 && run('crimeCd') === 7 && run('wantedChanges.length') === 0, 'a level that does not move is left alone');
}

console.log('6) shared file hooks');
{
  ok(run("isOffJobVehicle({ storyOwned: true })") === true, 'a story car is off job');
  ok(read('../js/gameplay/gameplay-loop.js').includes("if (typeof tickStory === 'function') tickStory();"), 'the loop ticks the story');
  ok(/started = false; paused = false;\r?\n\s*if \(typeof quitStory === 'function'\) quitStory\(\);/.test(read('../js/ui/ui-match.js')), 'endGame quits the story');
  ok(read('../js/ui/input.js').includes('isStoryBusy'), 'the missions switch checks the story');
  ok(read('../js/gameplay/gameplay-population.js').includes('c.storyOwned'), 'population keeps story cars');
}

finish();
