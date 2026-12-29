import { createChecker } from './story-runtime-test-helpers.mjs';
import { ACT_3_MISSIONS, simReadyFor } from './story-act3-play-kit.mjs';

const { ok, finish } = createChecker();
const LOST_EVIDENCE = ACT_3_MISSIONS.find(mission => mission.id === 37);
const VERA_STEP = 3, SAY_STEP = 4;
const TICKS_BEFORE_END = 60, TICKS_AFTER_END = 600;

const HELPERS = `
  var countVeraTicks = ticks => Array.from({ length: ticks }, () => {
    player.health = 100; wanted = 0;
    if (storyOffer) declineStoryOffer();
    update();
    return { veras: peds.filter(ped => ped.who === 'vera').length, running: !!storyMission };
  });
  var propVera = () => peds.find(ped => ped.who === 'vera' && ped.storyOwned);
  var releasePersonAt = (who, placeKey, offsetX = 0) => {
    const place = STORY_PLACES[placeKey];
    const person = makePed(place.x + offsetX, place.y, 'story');
    person.who = who; peds.push(person);
    releaseStoryPerson(person);
    return person;
  };
`;

function atTheHideout({ isSourceDone = false } = {}) {
  const sim = simReadyFor(LOST_EVIDENCE, {});
  sim.run(HELPERS);
  sim.run(`[32, 33, 34${isSourceDone ? ', 35' : ''}].forEach(id => { storyProgress = markStoryDone(storyProgress, id); })`);
  sim.run(`putPlayerAtPlace('phoneEvidence'); startStoryMission(storyDefById(37));
    for (let step = 0; step < ${VERA_STEP}; step++) storyAdvance(storyMission);
    putPlayerAtPlace('veraHideout', -600); update(); var oldVera = propVera()`);
  return sim;
}

const startTheSpeech = sim => sim.run(`putPlayerAtPlace('veraHideout', -30); tickStory()`);
const isAlwaysOne = ticks => ticks.every(tick => tick.veras === 1);
const onlyTheTriggerVera = sim => sim.run("!peds.includes(oldVera) && propVera().role === 'story' && storyHasTriggerEntity(35)");

console.log('1) passed with 35 open');
{
  const sim = atTheHideout();
  startTheSpeech(sim);
  ok(sim.run(`storyMission.stepIndex === ${SAY_STEP} && !!oldVera`), 'Vera hears the last speech');
  const ticks = sim.run(`countVeraTicks(${TICKS_AFTER_END + 400})`);
  const endTick = ticks.findIndex(tick => !tick.running);
  ok(endTick >= TICKS_BEFORE_END && ticks.length - endTick >= TICKS_AFTER_END, `the mission ends at tick ${endTick}`);
  ok(sim.run('storyProgress.done.includes(37)'), 'it is passed');
  ok(isAlwaysOne(ticks), `exactly one Vera on every tick (${[...new Set(ticks.map(tick => tick.veras))]})`);
  ok(onlyTheTriggerVera(sim), 'and she is the one of mission 35');
}

console.log('2) passed with 35 done');
{
  const sim = atTheHideout({ isSourceDone: true });
  startTheSpeech(sim);
  const ticks = sim.run(`countVeraTicks(${TICKS_AFTER_END + 400})`);
  ok(isAlwaysOne(ticks), 'exactly one Vera on every tick');
  ok(sim.run("peds.includes(oldVera) && oldVera.role === 'civ' && !oldVera.storyOwned"), 'she is released and stays in the street');
  ok(sim.run('dist(oldVera.x, oldVera.y, STORY_PLACES.veraHideout.x, STORY_PLACES.veraHideout.y) > 40'), 'and walks away');
}

console.log('3) abandoned or failed in the last steps');
for (const [reason, stepIndex] of [['abandoned', VERA_STEP], ['abandoned', SAY_STEP], ['time', VERA_STEP], ['time', SAY_STEP]]) {
  const sim = atTheHideout();
  if (stepIndex === SAY_STEP) startTheSpeech(sim);
  const before = sim.run(`countVeraTicks(${TICKS_BEFORE_END})`);
  ok(sim.run(`storyMission.stepIndex === ${stepIndex}`), `${reason} at step ${stepIndex}`);
  sim.run(`endStoryMission('failed', 'story.fail.${reason}')`);
  const after = sim.run(`countVeraTicks(${TICKS_AFTER_END})`);
  ok(isAlwaysOne([...before, ...after]), 'exactly one Vera on every tick');
  ok(onlyTheTriggerVera(sim), 'the one of mission 35 is left');
}

console.log('4) a car on the spot delays the Vera of 35');
{
  const sim = atTheHideout();
  startTheSpeech(sim);
  sim.run("var parkedOnHer = placeTestCar('veraHideout'); parkedOnHer.runVehicle = true");
  const blocked = sim.run(`countVeraTicks(${TICKS_AFTER_END})`);
  ok(sim.run('!storyHasTriggerEntity(35) && peds.includes(oldVera)'), 'the released Vera stays while the spot is taken');
  sim.run('oldVera.x += 200; cars.splice(cars.indexOf(parkedOnHer), 1)');
  const cleared = sim.run(`countVeraTicks(${TICKS_BEFORE_END})`);
  ok(isAlwaysOne([...blocked, ...cleared]), 'exactly one Vera on every tick');
  ok(onlyTheTriggerVera(sim), 'the one of mission 35 takes her place, also after she walked off');
}

console.log('5) any person, and only one released on the spot');
{
  const sim = atTheHideout();
  sim.run("quitStory(); cars.length = 0; peds.length = 0; storyProgress = markStoryDone(emptyStoryProgress(), 1); putPlayerAtPlace('sal', -300)");
  sim.run("var onSpot = releasePersonAt('sal', 'sal'), farOff = releasePersonAt('sal', 'sal', 200), stranger = releasePersonAt('iris', 'sal'); tickStory()");
  ok(sim.run('storyHasTriggerEntity(2) && !peds.includes(onSpot)'), 'the released Sal on the spot goes');
  ok(sim.run('peds.includes(farOff)'), 'a Sal released elsewhere stays');
  ok(sim.run('peds.includes(stranger)'), 'another person released there stays');
}

finish();
