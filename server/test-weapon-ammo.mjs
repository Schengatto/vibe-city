import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
const { BUNDLE, JS_DIR, createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('AMMO01', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'core/save.js'), 'utf8'), context, { filename: 'core/save.js' });
const run = source => vm.runInContext(source, context);
const toasts = [];
context.toast = message => toasts.push(message);
run('MP = null; started = true; violenceOn = true; player.car = null;');

const loadPlayer = (weaponIndex, count) => run(`player.owned[${weaponIndex}] = true; player.weaponIdx = ${weaponIndex}; player.ammo[${weaponIndex}] = ${count};`);
const pull = weaponIndex => run(`pullTrigger(WEAPONS[${weaponIndex}])`);
const ammoOf = weaponIndex => run(`player.ammo[${weaponIndex}]`);

console.log('1) every weapon except fists carries a load');
ok(run('WEAPONS.every(w => w.melee ? w.ammo === undefined : Number.isInteger(w.ammo) && w.ammo > 0)'), 'non-melee weapons have a positive integer load, fists none');
ok(run('player.ammo.length === WEAPONS.length && player.ammo.every(count => count === 0)'), 'the player starts with an empty ammo list parallel to owned');

console.log('2) one trigger pull spends one');
const weaponIndexByKey = key => run(`WEAPONS.findIndex(w => w.k === '${key}')`);
for (const key of ['pistol', 'smg', 'shotgun', 'grenade', 'flamer', 'rocket']) {
  const weaponIndex = weaponIndexByKey(key);
  loadPlayer(weaponIndex, 10);
  pull(weaponIndex);
  ok(ammoOf(weaponIndex) === 9, `${key}: one pull spends 1 (${ammoOf(weaponIndex)})`);
}
const shotgunIndex = weaponIndexByKey('shotgun');
loadPlayer(shotgunIndex, 10);
run('bullets.length = 0');
pull(shotgunIndex);
ok(run('bullets.length') === run(`WEAPONS[${shotgunIndex}].pellets`) && ammoOf(shotgunIndex) === 9, 'a whole shotgun blast costs a single shell');
run('player.weaponIdx = 0; player.ammo[0] = 0;');
pull(0);
ok(ammoOf(0) === 0 && run('player.weaponIdx') === 0, 'fists never spend ammo');

console.log('3) the last round drops the weapon');
toasts.length = 0;
loadPlayer(1, 1);
pull(1);
ok(ammoOf(1) === 0 && run('player.owned[1]') === false && run('player.weaponIdx') === 0, 'at 0 the pistol is dropped and fists are equipped');
ok(toasts.some(message => message.includes(run("t('ammo.empty', { icon: '' })").trim())), 'the out-of-ammo toast is shown');

console.log('4) acquiring a weapon grants a full load');
run(`player.owned[3] = false; player.ammo[3] = 0; cash = 1000;
  const shop = landmarks.find(l => l.type === 'gunshop'); player.x = shop.door.x; player.y = shop.door.y;`);
run('weaponKey(3)');
ok(run('player.owned[3]') === true && ammoOf(3) === run('WEAPONS[3].ammo'), 'buying the shotgun grants a full load');
run('player.owned[4] = false; player.ammo[4] = 0;');
run('openCrate(player, 4)');
ok(run('player.owned[4]') === true && ammoOf(4) === run('WEAPONS[4].ammo'), 'a weapon crate grants a full load');

console.log('5) single-player save');
run('player.owned = WEAPONS.map((w, i) => i < 3); player.ammo = WEAPONS.map((w, i) => i === 1 ? 7 : i === 2 ? 50 : 0);');
const saved = JSON.parse(JSON.stringify(run('captureSave()')));
ok(saved.player.ammo[1] === 7 && saved.player.ammo[2] === 50, 'the save stores the ammo list');
run('player.ammo = WEAPONS.map(() => 0)');
context.savedForTest = saved;
ok(run('applySave(savedForTest)') && ammoOf(1) === 7 && ammoOf(2) === 50 && ammoOf(3) === 0, 'loading restores the counts');
delete saved.player.ammo;
context.savedForTest = saved;
ok(run('applySave(savedForTest)') && ammoOf(1) === run('WEAPONS[1].ammo') && ammoOf(2) === run('WEAPONS[2].ammo') && ammoOf(3) === 0, 'an old save without ammo gives a full load per owned weapon');

console.log('6) multiplayer restore of an old row');
const sim = createRoomSim('AMMO02');
sim.restorePlayer('p1', 'Old', 0, { own: [true, true, false, false, false, false, false] });
ok(sim._player('p1').ammo[1] === 36 && sim._player('p1').ammo[2] === 0, 'a row without am gives a full load per owned weapon');

console.log(`\n${pass} ok, ${fail} fail`);
process.exit(fail ? 1 : 0);
