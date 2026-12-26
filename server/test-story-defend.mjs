import { createChecker } from './story-runtime-test-helpers.mjs';
import { createDefendSim } from './story-defend-test-helpers.mjs';

const { ok, finish } = createChecker();
const peaceful = createDefendSim({ violence: false });
const violent = createDefendSim({ violence: true });

console.log('1) the strength of the car');
{
  const sim = peaceful;
  sim.startDefend([1]);
  sim.tick(1);
  ok(sim.run("defendedCar().color === STORY_VEHICLES.qiuCar.color && defendedCar().x === defendPlace.x") && sim.attackerCount() === 1, 'the car is there and the first wave starts with it');
  ok(sim.run('storyMission.actors.people.length === 1 && assailants()[0].storyOwned && !assailants()[0].storyHome'), 'the attacker is an actor of the mission without a home');
  ok(sim.run('Math.round(distanceToCar(assailants()[0]))') >= 415, 'he starts on the outer ring');
  let onTheWay = 0;
  while (sim.run('distanceToCar(assailants()[0])') > 113 && onTheWay < 400) { sim.tickHealthy(1); onTheWay++; }
  ok(onTheWay > 100 && onTheWay < 400 && sim.run('defendState().strength') === 100, `on the way he takes nothing (${onTheWay} ticks)`);
  sim.tickHealthy(30);
  const before = sim.run('defendState().strength');
  sim.tickHealthy(60);
  ok(Math.abs(before - sim.run('defendState().strength') - 1.5) < 1e-9, 'at the car he takes 1.5 in a second');
  ok(sim.run('distanceToCar(assailants()[0])') > 85 && sim.run('distanceToCar(assailants()[0])') <= 90, 'he stands 90 px from the car');
  ok(sim.run('shots') === 0, 'with violence off he never shoots');
}

console.log('2) strength 0 fails');
{
  const sim = peaceful;
  sim.startDefend([4]);
  sim.tick(1);
  sim.run('assailants().forEach((attacker, index) => putAtCar(attacker, index % 2 ? 80 : -80))');
  sim.tickHealthy(980);
  ok(sim.run('isStoryActive()'), 'the car holds for 980 ticks against a wave of 4');
  sim.tickHealthy(25);
  ok(sim.lastEnd() === 'failed story.fail.defend', `after 17 seconds the mission fails (${sim.lastEnd()})`);
  ok(sim.run('assailants().length') === 0 && sim.run('liveStoryEntities().length') === 0, 'no attacker is left after the failure');
}

console.log('3) the car must stay near its place');
{
  const sim = peaceful;
  for (const [distance, end] of [[400, null], [401, 'failed story.fail.vehicle']]) {
    sim.startDefend();
    sim.tick(1);
    sim.run(`defendedCar().x = defendPlace.x + ${distance}; tickStory()`);
    ok(sim.lastEnd() === end, `${distance} px away: ${end || 'the mission goes on'}`);
  }
}

console.log('4) ways to beat an attacker');
{
  const sim = peaceful;
  sim.startDefend([1]);
  sim.tick(1);
  sim.run('var target = assailants()[0]; putAtCar(target)');
  sim.tickHealthy(44, 'player.x = target.x + 50; player.y = target.y;');
  ok(sim.attackerCount() === 1, '44 ticks near him are not enough');
  sim.tickHealthy(1, 'player.x = target.x + 70; player.y = target.y;');
  sim.tickHealthy(44, 'player.x = target.x + 50; player.y = target.y;');
  ok(sim.attackerCount() === 1, 'a step out of the 60 px starts the count again');
  sim.run('player.health = 100; tickStory()');
  ok(sim.lastEnd() === 'passed null', '45 ticks in a row beat him, and with the last one the step is done at once');
  ok(sim.run("target.role === 'civ' && !target.armed && !target.storyAssault && !target.storyOwned && target.panic === 60"), 'he is an ordinary scared person again');
  const distanceBefore = sim.run('dist(target.x, target.y, player.x, player.y)');
  sim.tick(30);
  ok(sim.run('dist(target.x, target.y, player.x, player.y)') > distanceBefore + 30, 'he runs away from the player');

  sim.startDefend([1]);
  sim.tick(1);
  sim.run(`target = assailants()[0]; putAtCar(target, 90);
    var ram = makeParked(target.x + 70, target.y, Math.PI); cars.push(ram); seatTestPlayerIn(ram); ram.speed = -5; ram.angle = 0;`);
  sim.tickHealthy(20, 'if (player.car) player.car.speed = -5;');
  ok(sim.lastEnd() === 'passed null', `a push with the car beats him in peace mode (${sim.lastEnd()})`);

  violent.startDefend([1]);
  violent.tick(1);
  violent.run(`target = assailants()[0]; putAtCar(target, 90); player.x = target.x + 100; player.y = target.y; player.aim = Math.PI;
    playerShoot(WEAPONS.find(weapon => weapon.spd && !weapon.melee && !weapon.rocket && !weapon.grenade && !weapon.fire))`);
  violent.tickHealthy(20);
  ok(violent.run('target.ko') && violent.lastEnd() === 'passed null', 'with violence on a bullet beats him');
  ok(violent.run('assailants().length') === 0, 'the man on the ground keeps no story flag');
}

console.log('5) a scared attacker does not shoot again');
{
  const sim = violent;
  sim.startDefend([1, 1]);
  sim.tick(1);
  sim.run('target = assailants()[0]; putAtCar(target); player.x = target.x + 150; player.y = target.y');
  sim.tickHealthy(200);
  ok(sim.run('target.armed') && sim.run('shots') > 0, `with violence on he shoots at a near player (${sim.run('shots')} shots)`);
  sim.run('player.x = target.x + 20; player.y = target.y; player.aim = Math.PI; target.shootCd = 0; shots = 0; punchPed(target, WEAPONS.find(weapon => weapon.melee)); updatePed(target)');
  ok(sim.run('target.panic > 0 && shots') === 0, 'he does not shoot in the tick of the punch');
  sim.tickHealthy(1);
  ok(sim.attackerCount() === 0 && sim.run('target.armed === false && peds.includes(target)'), 'one punch beats him and he drops the gun');
  sim.run('shots = 0; defendState().nextWaveFrame = Infinity');
  sim.tickHealthy(600, 'if (peds.includes(target)) { player.x = target.x + 100; player.y = target.y; }');
  ok(sim.run('isStoryActive() && shots') === 0, 'no shot in the next 600 ticks');
}

console.log('6) three waves and their timer');
{
  const sim = peaceful;
  sim.startDefend();
  sim.tick(1);
  const sizes = [];
  for (const wave of [1, 2, 3]) {
    sizes.push(sim.attackerCount());
    sim.run('scareWave(); tickStory()');
    if (wave === 3) break;
    ok(sim.attackerCount() === 0 && sim.run('storyMissionTarget() === defendedCar()'), `wave ${wave} is beaten and the guide shows the car`);
    sim.tickHealthy(119);
    ok(sim.attackerCount() === 0, 'no new attacker 119 ticks later');
    sim.tickHealthy(1);
    ok(sim.attackerCount() > 0 && sim.run('defendState().wavesStarted') === wave + 1, 'the next wave comes at 120');
  }
  ok(sizes.join() === '2,3,4', `the waves have 2, 3 and 4 attackers (${sizes})`);
  ok(sim.lastEnd() === 'passed null' && sim.run('assailants().length') === 0, 'the step is done as soon as the last wave is beaten, and no attacker is left');
}

finish();
