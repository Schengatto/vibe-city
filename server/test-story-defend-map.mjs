import { createChecker } from './story-runtime-test-helpers.mjs';
import { createDefendSim, DEFEND_STEP } from './story-defend-test-helpers.mjs';
import { readJsSource } from './story-ui-test-helpers.mjs';

const { ok, finish } = createChecker();
const LINE_LIMIT = 48;
const sim = createDefendSim({ violence: false });

console.log('1) an attacker who cannot reach the car');
{
  sim.startDefend([1]);
  sim.tick(1);
  sim.run('var stuck = assailants()[0], keepStuck = () => { stuck.x = defendPlace.x + 300; stuck.y = defendPlace.y; }');
  sim.tickHealthy(1199, 'keepStuck();');
  ok(sim.attackerCount() === 1, 'after 1199 ticks he is still in the wave');
  sim.tickHealthy(1, 'keepStuck();');
  ok(sim.lastEnd() === 'passed null', '1200 ticks after his start he is beaten');
  sim.startDefend([1]);
  sim.tick(1);
  sim.run('putAtCar(assailants()[0])');
  sim.tickHealthy(1300);
  ok(sim.attackerCount() === 1, 'an attacker who reached the car stays for longer than that');
}

console.log('2) blocked spots only delay');
{
  sim.reset();
  sim.run("sendPlayerAway(); var blocker = placeTestCar('qiuCarDefend')");
  sim.startMission([DEFEND_STEP]);
  sim.tickHealthy(200);
  ok(sim.run('isStoryActive() && defendedCar() === null && assailants().length === 0'), 'with a car on the spot there is no story car and no wave');
  ok(sim.run('storyMissionTarget() === defendPlace && storyMissionLine()') === 'Protect the car. Wave 1/3, 100%', 'the guide shows the place in the meantime');
  sim.run('cars.splice(cars.indexOf(blocker), 1)');
  sim.tick(1);
  ok(sim.run('defendedCar() !== null') && sim.attackerCount() === 2, 'once the spot is free the car and the wave come');

  sim.run('quitStory(); var realSpotFree = storyGunmanSpotFree, freeSpots = 0; storyGunmanSpotFree = spot => freeSpots-- > 0');
  sim.startDefend([3]);
  sim.tickHealthy(300);
  ok(sim.run('isStoryActive() && defendState().missingAttackers') === 3 && sim.attackerCount() === 0, 'with no free spot on the ring the wave waits and is not beaten');
  sim.run('freeSpots = 1');
  sim.tickHealthy(1);
  ok(sim.attackerCount() === 1 && sim.run('defendState().missingAttackers') === 2, 'one free spot brings one attacker');
  sim.run('scareWave()');
  sim.tickHealthy(5);
  ok(sim.run('isStoryActive() && defendState().wavesStarted') === 1, 'the wave is not beaten while two are missing');
  sim.run('storyGunmanSpotFree = realSpotFree');
  sim.tickHealthy(1);
  ok(sim.attackerCount() === 2, 'the missing two come when the ring is free');
}

console.log('3) how many attackers reach the car on the real map');
{
  sim.startDefend();
  sim.tick(1);
  let reached = 0;
  for (const size of [2, 3, 4]) {
    sim.run('var wave = [...defendState().attackers]');
    sim.tickHealthy(600, 'defendState().strength = 100;');
    const reachedInWave = sim.run('wave.filter(attacker => attacker.storyAssault && attacker.storyAssault.reachedCar).length');
    ok(sim.run('wave.length') === size && reachedInWave >= 1, `wave of ${size}: ${reachedInWave} reach the 110 px range`);
    reached += reachedInWave;
    sim.run('scareWave()');
    sim.tickHealthy(121);
  }
  ok(reached >= 5, `${reached} of 9 reach the car when nobody stops them`);
  sim.run('quitStory(); var realApproach = storyApproachIsOpen; storyApproachIsOpen = () => false');
  sim.startDefend();
  sim.tick(1);
  ok(sim.attackerCount() === 2, 'when no spot has an open way the wave still comes');
  sim.run('storyApproachIsOpen = realApproach');
}

const WALK_TO_THE_TARGET = `
  var pressed = new Set(), fastestStep = 0, lastX = 0, lastY = 0;
  held = (...codes) => codes.some(code => pressed.has(code));
  function pressTowards(gap, forward, backward) { if (Math.abs(gap) > 8) pressed.add(gap > 0 ? forward : backward); }
  function walkToAttacker() {
    if (lastX) fastestStep = Math.max(fastestStep, dist(player.x, player.y, lastX, lastY));
    lastX = player.x; lastY = player.y; pressed.clear();
    const target = storyMissionTarget();
    if (!target.storyAssault || dist(player.x, player.y, target.x, target.y) < 30) return;
    pressTowards(target.x - player.x, 'KeyD', 'KeyA'); pressTowards(target.y - player.y, 'KeyS', 'KeyW');
  }
`;

console.log('4) a player on foot, at foot speed, with violence off');
{
  const walker = createDefendSim({ violence: false });
  walker.run(WALK_TO_THE_TARGET);
  walker.startDefend();
  walker.run('var confronted = 0, realScare = storyScareAttacker; storyScareAttacker = attacker => { if (attacker.storyAssault.confrontTicks >= STORY_CONFRONT_TICKS) confronted++; realScare(attacker); }');
  let lowest = 100;
  for (let ticks = 0; ticks < 6000 && walker.run('isStoryActive()'); ticks++) {
    walker.run('walkToAttacker()');
    walker.tick(1);
    if (walker.run('isStoryActive()')) lowest = walker.run('defendState().strength');
  }
  ok(walker.run('fastestStep') > 2 && walker.run('fastestStep') < 2.61, `he never moves faster than a person (${walker.run('fastestStep').toFixed(2)} px per tick)`);
  ok(walker.lastEnd() === 'passed null', `he beats the three waves (${walker.lastEnd()})`);
  ok(walker.run('confronted') >= 6, `${walker.run('confronted')} of 9 attackers give up because he stands near them`);
  ok(lowest > 80, `the car keeps ${lowest.toFixed(1)}%`);
}

console.log('5) the line and the shared code');
{
  sim.startDefend();
  sim.tick(1);
  for (const language of ['en', 'it']) {
    sim.run(`LANG = '${language}'; defendState().wavesStarted = 3`);
    const line = sim.run('storyMissionLine()');
    ok(line.includes('3/3, 100%') && line.length <= LINE_LIMIT, `${language}: "${line}" has ${line.length} characters`);
  }
  sim.run("LANG = 'en'; defendState().strength = 0.2");
  ok(sim.run('storyMissionLine()').endsWith(' 1%'), 'a car that still stands never shows 0%');
  ok(sim.run('player.x = assailants()[1].x; player.y = assailants()[1].y; storyMissionTarget() === assailants()[1]'), 'the guide shows the nearest attacker');
  ok(readJsSource('gameplay/gameplay-peds.js').includes("p.storyAssault && typeof updateStoryAttacker === 'function'"), 'the ped update guards the attackers with typeof');
  ok(readJsSource('render/render-people.js').includes('!p.storyAssault'), 'an attacker has no thief bubble');
}

finish();
