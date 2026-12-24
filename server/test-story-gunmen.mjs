import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim, readJsSource } from './story-ui-test-helpers.mjs';
const { ok, finish } = createChecker();
const ESCAPE = { type: 'escape', place: 'sal', gunmen: 3, hunters: 0, line: 'story.hotDelivery.line4' };
const COUNT_SHOTS = "var shots = 0; var realFire = fireCrookBullet; fireCrookBullet = (...args) => { shots++; return realFire(...args); };";

function startEscape(sim, step = ESCAPE) {
  sim.reset();
  sim.run('missionsOn = true');
  return sim.startMission([step]);
}

function gunmenOf(sim) {
  return sim.run('peds.filter(ped => ped.storyHome).length');
}

function runWithHealth(sim, ticks, perTick = '') {
  let farthest = 0;
  for (let spent = 0; spent < ticks; spent++) {
    sim.run(`player.health = 100; downT = 0; ${perTick}`);
    sim.tick(1);
    farthest = Math.max(farthest, sim.run('Math.max(0, ...peds.filter(ped => ped.storyHome).map(ped => dist(ped.x, ped.y, ped.storyHome.x, ped.storyHome.y)))'));
  }
  return farthest;
}

console.log('1) spawning on a fixed ring');
{
  const first = createUiSim(), second = createUiSim();
  [first, second].forEach(sim => startEscape(sim));
  const positions = sim => sim.run('JSON.stringify(peds.filter(ped => ped.storyHome).map(ped => [ped.x, ped.y]))');
  ok(gunmenOf(first) === 3, 'three gunmen are created');
  ok(positions(first) === positions(second), 'two runs place them on the same spots');
  ok(first.run("peds.filter(ped => ped.storyHome).every(ped => ped.role === 'robber' && ped.storyOwned && ped.storyHome.x === ped.x && ped.storyHome.y === ped.y && ped.fireCdMin === 45 && ped.fireCdMax === 80)"), 'each gunman is a story crook that remembers where it appeared');
  ok(first.run("storyMission.actors.people.length === 3 && [...new Set(peds.filter(ped => ped.storyHome).map(ped => Math.round(dist(ped.x, ped.y, player.x, player.y))))].every(radius => [200, 240, 280].includes(radius))"), 'they are tracked by the mission and stand on the radii 200, 240 or 280');
  first.run('quitStory()');
  ok(gunmenOf(first) === 0, 'ending the mission removes every gunman');
  ok(first.run('spawnStoryGunmen(2, player.x, player.y).length') === 0, 'with no mission no gunman is created');
}

console.log('2) a blocked ring spot is skipped');
{
  const sim = createUiSim();
  startEscape(sim, { ...ESCAPE, gunmen: 0 });
  const first = sim.run('globalThis.freeSpot = { ...spawnStoryGunmen(1, player.x, player.y)[0].storyHome }');
  sim.run("globalThis.blocker = makeParked(freeSpot.x, freeSpot.y, 0); blocker.runVehicle = true; cars.push(blocker)");
  const second = sim.run('spawnStoryGunmen(1, player.x, player.y)[0].storyHome');
  ok(second.x !== first.x || second.y !== first.y, 'a car on the first spot moves the gunman to another one');
  ok(sim.run('storyDistanceToCarBox(blocker, storyMission.actors.people.at(-1).x, storyMission.actors.people.at(-1).y) >= STORY_PERSON_SPOT_REACH'), 'the new spot is clear of the car');
  sim.run('quitStory()');
}

console.log('3) the 500 px leash');
{
  const sim = createUiSim();
  startEscape(sim);
  sim.run("globalThis.gunman = peds.find(ped => ped.storyHome)");
  sim.run('gunman.x = gunman.storyHome.x + 499; gunman.y = gunman.storyHome.y');
  ok(sim.run('holdStoryGunman(gunman)') === true && sim.run('dist(gunman.x, gunman.y, gunman.storyHome.x, gunman.storyHome.y)') < 499, 'at the edge the gunman goes back and the function returns true');
  sim.run('gunman.x = gunman.storyHome.x + 100; gunman.y = gunman.storyHome.y');
  ok(sim.run('holdStoryGunman(gunman)') === false, 'inside the circle the function returns false');
  sim.run('gunman.x = gunman.storyHome.x + 499; holdStoryGunman(gunman); gunman.hitX = gunman.hitY = false; gunman.x = gunman.storyHome.x + 460');
  ok(sim.run('holdStoryGunman(gunman)') === true, 'a gunman on his way back keeps going at 460 px');
  sim.run('gunman.x = gunman.storyHome.x + 449');
  ok(sim.run('holdStoryGunman(gunman)') === false, 'he turns to the player again below 450 px');
  sim.run('gunman.x = gunman.storyHome.x + 460');
  ok(sim.run('holdStoryGunman(gunman)') === false, 'a gunman going out is not held at 460 px');
  sim.run('gunman.storyReturning = true; gunman.hitX = true');
  ok(sim.run('holdStoryGunman(gunman)') === true, 'a wall that he slides along does not end the return');
  let farthest = 0;
  for (const [dx, dy] of [[900, 0], [0, 900], [-900, 0], [0, -900]]) {
    farthest = Math.max(farthest, runWithHealth(sim, 300, `player.x = gunman.storyHome.x + ${dx}; player.y = gunman.storyHome.y + ${dy};`));
  }
  ok(farthest <= 500, `no gunman goes farther than 500 px from home in 1200 ticks (farthest ${farthest.toFixed(1)})`);
  ok(farthest > 300, 'they do chase, up to the leash');
  sim.run('quitStory()');
}

console.log('3b) a wall that stops the way back');
{
  const sim = createUiSim({ violence: true });
  startEscape(sim, { ...ESCAPE, gunmen: 1 });
  sim.run(`globalThis.gunman = peds.find(ped => ped.storyHome);
    globalThis.realBoxHits = boxHits; globalThis.wallX = Math.floor((gunman.storyHome.x + 480) / T) * T;
    boxHits = (x, y, halfWidth, halfHeight) => x - halfWidth < wallX && x > gunman.storyHome.x + 400;
    gunman.x = gunman.storyHome.x + 498; gunman.y = gunman.storyHome.y;
    gunman.shootCd = 0; bullets.length = 0;
    player.x = gunman.storyHome.x + 700; player.y = gunman.storyHome.y;`);
  ok(sim.run('Array.from({ length: 20 }, () => holdStoryGunman(gunman)).every(held => held)') && sim.run('gunman.storyReturnBlocked'), 'he is held on the way back and at the wall');
  sim.run('gunman.storyReturnBlocked = false; gunman.x = gunman.storyHome.x + 498');
  const headings = sim.run(`Array.from({ length: 600 }, () => { player.health = 100; updatePed(gunman); return Math.abs(gunman.facing) < 1 ? 'player' : 'home'; })`);
  const turns = headings.filter((heading, index) => index > 0 && heading !== headings[index - 1]).length;
  ok(turns === 1 && headings.at(-1) === 'player', `he turns to the player once and waits (turns ${turns})`);
  sim.run('bullets.length = 0; for (let step = 0; step < 200; step++) { player.health = 100; updatePed(gunman); }');
  ok(sim.run('bullets.length') > 1, 'he keeps shooting while he waits');
  sim.run('boxHits = realBoxHits');
  const waitedAt = sim.run('gunman.x');
  sim.run('player.x = gunman.storyHome.x + 100; for (let step = 0; step < 60; step++) updatePed(gunman)');
  ok(sim.run('gunman.x') < waitedAt - 20, 'he chases again once the player is back inside the circle');
  sim.run('quitStory()');
}

console.log('4) violence on: they shoot');
{
  const sim = createUiSim({ violence: true });
  startEscape(sim);
  sim.run(COUNT_SHOTS);
  sim.run("globalThis.target = peds.find(ped => ped.storyHome); player.x = target.x - 150; player.y = target.y");
  runWithHealth(sim, 1200, "bullets.length = Math.min(bullets.length, 400);");
  ok(sim.run('shots') >= 1, `at least one bullet within 300 px (${sim.run('shots')} shots)`);
  ok(sim.run('peds.filter(ped => ped.storyHome).every(ped => ped.armed === true)'), 'with violence on the gunmen are armed');
  sim.run('quitStory()');
}

console.log('5) violence off: they close in and never shoot');
{
  const sim = createUiSim({ violence: false });
  startEscape(sim, { ...ESCAPE, gunmen: 1 });
  sim.run(COUNT_SHOTS);
  sim.run("globalThis.target = peds.find(ped => ped.storyHome); player.x = target.x - 250; player.y = target.y");
  ok(sim.run('target.armed === false'), 'the gunman is not armed in peace mode');
  const startDistance = sim.run('dist(target.x, target.y, player.x, player.y)');
  let farthest = 0, closest = Infinity;
  for (let spent = 0; spent < 1200; spent++) {
    sim.run('player.health = 100; downT = 0;');
    sim.tick(1);
    const distance = sim.run('dist(target.x, target.y, player.x, player.y)');
    farthest = Math.max(farthest, distance); closest = Math.min(closest, distance);
  }
  ok(sim.run('shots') === 0 && sim.run('bullets.every(bullet => bullet.fromPlayer)'), '0 bullets in 1200 ticks');
  ok(startDistance > 240 && farthest <= 300, `he never ends farther than 300 px from a player who stands still (farthest ${farthest.toFixed(1)})`);
  ok(closest < 230, `he closes in or strafes (closest ${closest.toFixed(1)})`);
  sim.run('quitStory()');
}

console.log('6) the escape step');
{
  const sim = createUiSim();
  startEscape(sim, { ...ESCAPE, hunters: 2 });
  sim.tick(2);
  ok(sim.run('isStoryActive()') && sim.run('storyMissionTarget().x === STORY_PLACES.sal.x'), 'the step runs, ignores the hunters and aims at the place');
  sim.run("putPlayerAtPlace('sal', 45)"); sim.tick(1);
  ok(sim.run('isStoryActive()'), 'at 45 px on foot the step is not done');
  sim.run("putPlayerAtPlace('sal', 30)"); sim.tick(1);
  ok(!sim.run('isStoryActive()') && sim.run("storyEnds.at(-1).outcome") === 'passed', 'inside the goal radius the step is done');
  ok(gunmenOf(sim) === 0, 'the gunmen are gone with the mission');
}

console.log('7) the code that the server also loads');
{
  const peds = readJsSource('gameplay/gameplay-peds.js'), people = readJsSource('render/render-people.js');
  ok(peds.includes("p.storyHome && typeof holdStoryGunman === 'function'"), 'the ped update guards the story branch with typeof');
  ok(people.includes("p.role === 'robber' && !p.storyHome"), 'a gunman has no thief bubble');
}

finish();
