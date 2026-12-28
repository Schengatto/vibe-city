import { createRequire } from 'node:module';
import { createChecker } from './story-runtime-test-helpers.mjs';
import { createFireSim, startArmoredChase, reachStopCar } from './story-fire-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const MISSION_STEPS = STORY_MISSIONS.find(mission => mission.id === 15).steps;
const CHASE_STEPS = MISSION_STEPS.slice(1);
const { ok, finish } = createChecker();

const sim = createFireSim();
const peaceful = createFireSim({ violence: false });
const { run, tick } = sim;
const startChase = (target = sim) => startArmoredChase(target, CHASE_STEPS);

console.log('1) the chase starts');
{
  startArmoredChase(sim, MISSION_STEPS);
  run("seatTestPlayerIn(placeTestCar('deputyStart')); player.car.speed = 3; player.x += 901; tickStory()");
  ok(run('stepType()') === 'reach', '901 px away is too far');
  run("putPlayerAtPlace('deputyStart', 899); tickStory()");
  ok(run('stepType()') === 'stopCar' && run('fleeingNow().storyArmored === true'), 'a moving car within 900 px starts the armoured car');
}
const looks = [];
for (const [violence, target] of [[true, sim], [false, peaceful]]) {
  const masses = [];
  for (let attempt = 0; attempt < 30; attempt++) {
    startChase(target);
    masses.push(target.run('fleeingNow().mass'));
    looks.push(target.run('[fleeingNow().livery, fleeingNow().color, fleeingNow().isTaxi, fleeingNow().health, fleeingNow().getawayFullHealth].join()'));
  }
  console.log('  violence', violence, 'mass', Math.min(...masses).toFixed(2), 'to', Math.max(...masses).toFixed(2));
  ok(masses.every(mass => mass >= 0.85 && mass <= 1.45), 'the mass is from 0.85 to 1.45');
  ok(target.run('fleeingNow().getawayArmed') === violence, `armed: ${violence}`);
  ok(target.run('vehicleKindOf(fleeingNow())') === 'armored', 'it counts as an armoured vehicle');
}
ok(looks.every(look => look === 'armored,#8a8f9a,false,150,150'), `the same armoured look and 150 health with violence on and off (${[...new Set(looks)].join(' | ')})`);

console.log('2) bullets and flames');
{
  startChase();
  run('shootCar(fleeingNow(), 50)');
  tick(1);
  ok(run('fleeingNow().health') === 100 && run('!getawayDisabled(fleeingNow())') && run('stepType()') === 'stopCar', '50 pistol bullets do not stop it');
  run('shootCar(fleeingNow(), 47)');
  ok(run('!getawayDisabled(fleeingNow())'), '97 bullets are not enough');
  run('shootCar(fleeingNow(), 1)');
  ok(run('getawayDisabled(fleeingNow())'), 'the 98th bullet stops it');
}
{
  startChase();
  run('shootCar(fleeingNow(), 97, true)');
  ok(run('fleeingNow().health') === 53 && run('!fleeingNow().burning'), '97 flames take 1 each and never make it burn');
  run("var ordinary = placeTestCar('spawnPhone'); ordinary.health = 1000; shootCar(ordinary, 60, true)");
  ok(run('ordinary.burning === true') && run('ordinary.health') === 400, 'the same flames set an ordinary car on fire');
}
{
  const [shot, untouched] = [createFireSim(), createFireSim()];
  [shot, untouched].forEach(twin => startChase(twin));
  shot.run('shootCar(fleeingNow(), 10, true)');
  ok(shot.run('random()') === untouched.run('random()'), 'a flame on the armoured car draws no random number');
}
{
  reachStopCar(sim);
  const before = run('fleeingNow().health');
  run('shootCar(fleeingNow(), 1)');
  ok(run('!fleeingNow().storyArmored') && run('fleeingNow().health') === before - 10, 'the arsonist of mission 7 takes full bullet damage');
}

console.log('3) rockets and rams');
{
  startChase();
  run("putPlayerAtPlace('deputyStart', -400); var target = fleeingNow(); fireRocketAtCar(target)");
  ok(run('getawayDisabled(target)'), `one direct rocket stops it (health ${run('target.health')})`);
}
{
  startChase(peaceful);
  const equal = peaceful.run('ramsToDisable(1.1, 1.1)');
  startChase(peaceful);
  const light = peaceful.run('ramsToDisable(0.5, 1.45)');
  console.log('  rams at impact 5: equal masses', equal, ', 0.5 against 1.45', light);
  ok(equal === 8, '8 rams between equal masses');
  ok(light === 13, '13 rams of a moped against the heaviest car');
}

console.log('4) the road');
for (const [violence, target] of [[true, sim], [false, peaceful]]) {
  startChase(target);
  const gap = target.run('dist(fleeingNow().x, fleeingNow().y, STORY_PLACES.deputyStart.x, STORY_PLACES.deputyStart.y)');
  const driven = target.run('driveFleeingCarUntouched(1200)');
  console.log('  violence', violence, 'starts', Math.round(gap), 'px from the place, drives', Math.round(driven), 'px');
  ok(gap < 150, 'it starts within 150 px of deputyStart');
  ok(driven >= 1500 && target.run('stepType()') === 'stopCar', 'it drives at least 1500 px in 1200 ticks');
}

console.log('5) stopped and taken over');
for (const target of [sim, peaceful]) {
  startChase(target);
  target.run('disableFleeingCar(); holdFleeingCarStill(); standBesideFleeingCar()');
  const spot = target.run('fleeingNow().x + "," + fleeingNow().y');
  for (let spent = 0; spent < 30; spent++) { target.run('standBesideFleeingCar()'); target.tick(1); }
  ok(target.run('fleeingNow().x + "," + fleeingNow().y') === spot && target.run('stepType()') === 'stopCar', 'a disabled car stops');
  target.run('standBesideFleeingCar(); var taken = fleeingNow()');
  ok(target.run('dragOutGetawayDriver()') === true, 'the driver is pulled out');
  target.tick(1);
  ok(target.run('stepType()') === 'say', 'pulling the driver out completes the step');
  target.run('finishAfterStop()');
  ok(target.run('storyEnds.at(-1).outcome') === 'passed' && target.run('!taken.storyArmored && taken.health <= 100'), 'after the mission it is an ordinary car');
  target.run('peds.length = 0; player.x = taken.x + 30; player.y = taken.y; player.health = 100; toggleCar()');
  ok(target.run('player.car === taken && missionsOn'), 'the player takes it over');
  for (let spent = 0; spent < 120; spent++) { target.run('player.health = 100'); target.tick(1); }
  ok(target.run('runningJobs()') === 0, 'no job starts');
}

finish();
