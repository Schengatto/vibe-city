import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function openRoom(code) {
  const context = vm.createContext(stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  const run = expr => vm.runInContext(expr, context);
  run(`
    __sim.setPolice(true);
    var suspect = playerById(__sim.addPlayer('Suspect', 0));
    var bystander = playerById(__sim.addPlayer('Bystander', 1));
    __sim.tick();
    peds.length = 0; cars.length = 0; bullets.length = 0; rockets.length = 0;
    var pursuitOf = p => [p.wanted | 0, p.wantedHeat || 0, p.crimeCd | 0, p.armyHostileT | 0].join();
    var hitPedWithLateBullet = role => {
      peds.length = 0;
      peds.push(makePed(suspect.x, suspect.y, role));
      bullets.push({ x: suspect.x, y: suspect.y, vx: 0, vy: 0, life: 5, fromPlayer: true, owner: suspect });
      updateBullets();
    };
    var fireTankAt = role => {
      const tank = makeCar(suspect.x, suspect.y, 'player');
      tank.isTank = true; tank.gunCd = 0; tank.driver = 'player'; tank.owner = suspect.id; suspect.car = tank;
      loadP(suspect); mDownL = true; updateTankGun(tank); mDownL = false; saveP(suspect);
      loadP(bystander); saveP(bystander);
      const rocket = rockets[0];
      rocket.vx = 0; rocket.vy = 0; rocket.life = 1;
      peds.push(makePed(rocket.x, rocket.y, role));
      updateRockets();
    };
  `);
  return run;
}

console.log('a tank rocket is charged to the tank driver only');
{
  const run = openRoom('TANKCOP');
  run("fireTankAt('cop')");
  ok(run('suspect.wanted') > 0, 'the driver who blew up a cop is wanted');
  ok(run('pursuitOf(bystander)') === '0,0,0,0', `the other player stays clean (${run('pursuitOf(bystander)')})`);
}
{
  const run = openRoom('TANKARMY');
  run("fireTankAt('soldier')");
  ok(run('suspect.armyHostileT') > 0, 'the driver who blew up a soldier is hostile to the army');
  ok(run('bystander.armyHostileT | 0') === 0, 'the other player is not hostile to the army');
}

console.log('a player who is down cannot become wanted');
{
  const run = openRoom('LATESHOT');
  run('asPlayer(suspect, die)');
  run("hitPedWithLateBullet('cop')");
  ok(run('peds[0].ko') === true, 'the late bullet hits the cop');
  ok(run('pursuitOf(suspect)') === '0,0,0,0', `a late hit on a cop leaves no stars (${run('pursuitOf(suspect)')})`);
  run("hitPedWithLateBullet('soldier')");
  ok(run('peds[0].ko') === true, 'the late bullet hits the soldier');
  ok(run('pursuitOf(suspect)') === '0,0,0,0' && run('armyAlertT') === 0, 'a late hit on a soldier raises no army alarm');
}

console.log('respawn clears police and army for that player only');
for (const kind of ['dead', 'busted']) {
  const run = openRoom('RESPAWN' + kind);
  run(`
    asPlayer(suspect, () => startDown('${kind}'));
    for (const p of [suspect, bystander]) { p.wanted = 4; p.wantedHeat = 4.5; p.crimeCd = 500; p.armyHostileT = 900; }
    armyAlertT = 900;
    asPlayer(suspect, () => { downT = 1; updateDown(); });
  `);
  ok(run('suspect.downT') === 0, kind + ': the player has respawned');
  ok(run('pursuitOf(suspect)') === '0,0,0,0', `${kind}: no police or army pursuit after respawn (${run('pursuitOf(suspect)')})`);
  ok(run('pursuitOf(bystander)') === '4,4.5,500,900', `${kind}: the other player keeps their pursuit (${run('pursuitOf(bystander)')})`);
  ok(run('armyAlertT') === 900, kind + ': the army alarm stays up for the other player');
}

console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} ok, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
