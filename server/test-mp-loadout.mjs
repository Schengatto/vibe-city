import runtime from './sim-runtime.js';
const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const VEST = -1, OIL_CRATE = -2, CARGUN_CRATE = -3;
const tickUntil = (sim, done, limit = 400) => { for (let i = 0; i < limit && !done(); i++) sim.tick(); return done(); };
const freshCrates = sim => { const crates = sim._crates(); crates.length = 0; return crates; };
const weaponCratesOf = sim => sim._crates().filter(crate => crate.k !== OIL_CRATE && crate.k !== CARGUN_CRATE);
const eventKeys = pl => (pl.events || []).map(event => event.k);

console.log('1) crates spawn up to the target in multiplayer');
{
  const sim = createRoomSim('CRATES1');
  sim.addPlayer('Alice', 0);
  sim.tick();
  const crates = weaponCratesOf(sim);
  ok(crates.length === 40, `40 crates on a small map after the first tick (${crates.length})`);
  ok(crates.every(c => c.k === VEST || (Number.isInteger(c.k) && c.k >= 1 && c.k <= 6)), 'every crate holds a weapon 1..6 or the vest');
  sim._crates().length = 0;
  for (let i = 0; i < 119; i++) sim.tick();
  ok(weaponCratesOf(sim).length === 0, 'no refill before 2 s');
  sim.tick();
  ok(weaponCratesOf(sim).length === 1, 'one crate refilled after 2 s');
}

console.log('1b) driving over a crate opens it');
{
  const sim = createRoomSim('CRATES4');
  const A = sim.addPlayer('Alice', 0);
  const pa = sim._player(A);
  sim.tick();
  const car = sim._cars().find(c => c.role === 'parked');
  pa.x = car.x; pa.y = car.y;
  sim.applyInput(A, { b: 4 });
  sim.tick();
  sim.applyInput(A, { b: 0 });
  ok(pa.car === car, 'the player is driving');
  const crates = freshCrates(sim);
  crates.push({ x: car.x + 26, y: car.y, k: 3 });
  sim.tick();
  ok(pa.owned[3] === true && crates.length === 0, 'a crate within the car reach is opened from the driver seat');
}

console.log('2) weapon crates');
{
  const sim = createRoomSim('CRATES2');
  const A = sim.addPlayer('Alice', 0);
  const pa = sim._player(A);
  sim.tick();
  const crates = freshCrates(sim);
  crates.push({ x: pa.x, y: pa.y, k: 2 });
  sim.tick();
  ok(pa.owned[2] === true && pa.weaponIdx === 2, 'walking onto a weapon crate unlocks and equips it');
  ok(pa.ammo[2] === 120, `the crate grants a full load (${pa.ammo[2]})`);
  ok(crates.length === 0, 'the opened crate is removed');
  ok(eventKeys(pa).includes('crate.weapon'), 'the player gets a crate toast');
  ok(sim.snapshotFor(A).me.am[2] === 120, 'the snapshot carries the ammo list');
  crates.push({ x: pa.x, y: pa.y, k: 2 });
  sim.tick();
  ok(crates.length === 1, 'a crate with an owned weapon stays');
}

console.log('3) vest crate and armour');
{
  const sim = createRoomSim('CRATES3');
  const A = sim.addPlayer('Alice', 0);
  const pa = sim._player(A);
  sim.tick();
  const crates = freshCrates(sim);
  crates.push({ x: pa.x, y: pa.y, k: VEST });
  sim.tick();
  ok(pa.armor === 100 && crates.length === 0, 'a vest crate sets armour to 100 and is consumed');
  crates.push({ x: pa.x, y: pa.y, k: VEST });
  sim.tick();
  ok(crates.length === 1, 'a vest crate stays while armour is full');
  crates.length = 0;
  pa.health = 100;
  sim._hurt(A, 30);
  ok(pa.armor === 70 && pa.health === 100, `armour absorbs the hit first (armor ${pa.armor}, hp ${pa.health})`);
  pa.armor = 20;
  sim._hurt(A, 30);
  ok(pa.armor === 0 && pa.health === 90, `the overflow goes to health (armor ${pa.armor}, hp ${pa.health})`);
}

console.log('4) death resets the loadout and grants spawn protection');
{
  const sim = createRoomSim('LOADOUT1');
  const A = sim.addPlayer('Alice', 0);
  const pa = sim._player(A);
  sim.tick();
  freshCrates(sim);
  pa.owned[1] = true; pa.owned[6] = true; pa.weaponIdx = 6; pa.armor = 40;
  sim._hurt(A, 500);
  ok(pa.downT > 0 && pa.downKind === 'dead', 'the player is down');
  ok(pa.owned.every((own, i) => own === (i === 0)) && pa.weaponIdx === 0 && pa.armor === 0, 'weapons back to fists and armour 0');
  ok(pa.ammo.every(count => count === 0), 'ammo reset on down');
  ok(tickUntil(sim, () => pa.downT === 0), 'the player respawns');
  ok(pa.spawnProtT === 300, `spawn protection is 300 frames (${pa.spawnProtT})`);
  ok(eventKeys(pa).includes('spawn.protected'), 'the respawn toast mentions the protection');
  ok(sim.snapshotFor(A).me.sp === 300, 'the snapshot carries the protection frames');
  const B = sim.addPlayer('Bob', 1);
  ok(sim.snapshotFor(B).players.find(p => p.id === A).sp === 1, 'rivals see the protected flag');
  const hpBefore = pa.health;
  sim._hurt(A, 50);
  ok(pa.health === hpBefore, 'damage is ignored while protected');
  sim.tick();
  ok(pa.spawnProtT === 299, 'protection counts down');
  pa.shootCd = 0;
  sim.applyInput(A, { aim: 0, b: 2 });
  sim.tick();
  ok(pa.spawnProtT === 0, 'punching ends the protection');
  sim._hurt(A, 20);
  ok(pa.health === hpBefore - 20, 'damage applies again');
}

console.log('5) arrest resets the loadout without protection');
{
  const sim = createRoomSim('LOADOUT2');
  const A = sim.addPlayer('Alice', 0);
  const pa = sim._player(A);
  sim.tick();
  freshCrates(sim);
  pa.owned[3] = true; pa.weaponIdx = 3; pa.armor = 100;
  sim._startDown(A, 'busted');
  ok(pa.downKind === 'busted' && pa.owned.every((own, i) => own === (i === 0)) && pa.weaponIdx === 0 && pa.armor === 0, 'busted resets weapons and armour');
  ok(tickUntil(sim, () => pa.downT === 0), 'the player is released');
  ok(pa.spawnProtT === 0, 'no spawn protection after an arrest');
  ok(eventKeys(pa).includes('loadout.lost'), 'the release toast reports the lost loadout');
}

console.log('6) buying the vest at the gun shop');
{
  const sim = createRoomSim('VEST1');
  const A = sim.addPlayer('Alice', 0);
  const pa = sim._player(A);
  sim.tick();
  freshCrates(sim);
  const shop = sim._landmarks().find(l => l.type === 'gunshop');
  ok(!!shop, 'the city has a gun shop');
  pa.x = shop.door.x; pa.y = shop.door.y; pa.cash = 10; pa.events = [];
  sim.applyInput(A, { v: 1 });
  sim.tick();
  ok(pa.armor === 0 && pa.cash === 10 && eventKeys(pa).includes('shop.vestTooPoor'), 'too poor: nothing bought');
  pa.x = shop.door.x; pa.y = shop.door.y; pa.cash = 100;
  sim.applyInput(A, { v: 1 });
  sim.tick();
  ok(pa.armor === 100 && pa.cash === 40 && eventKeys(pa).includes('shop.vestBought'), 'the vest costs $60 and sets armour 100');
  pa.x = shop.door.x; pa.y = shop.door.y;
  sim.applyInput(A, { v: 1 });
  sim.tick();
  ok(pa.cash === 40 && eventKeys(pa).includes('shop.vestFull'), 'a full vest is not bought twice');
  pa.armor = 0; pa.x = shop.door.x + 400; pa.y = shop.door.y;
  sim.applyInput(A, { v: 1 });
  sim.tick();
  ok(pa.armor === 0 && eventKeys(pa).includes('shop.vestLocked'), 'the vest is only sold at the gun shop');
}

console.log('6b) weapon purchases report their outcome to the buyer');
{
  const sim = createRoomSim('SHOPW1');
  const A = sim.addPlayer('Alice', 0);
  const pa = sim._player(A);
  sim.tick();
  freshCrates(sim);
  const shop = sim._landmarks().find(l => l.type === 'gunshop');
  const pistolEvent = key => (pa.events || []).find(event => event.k === key && event.p && event.p.weapon === 'pistol');
  pa.x = shop.door.x; pa.y = shop.door.y; pa.cash = 0; pa.events = [];
  sim.applyInput(A, { w: 1 });
  sim.tick();
  ok(!pa.owned[1] && !!pistolEvent('shop.tooPoor'), 'too poor: the buyer is told the price');
  pa.cash = 50; pa.events = [];
  sim.applyInput(A, { w: 1 });
  sim.tick();
  ok(pa.owned[1] && pa.cash === 40 && !!pistolEvent('shop.bought'), 'bought: the buyer gets the purchase event');
  pa.weaponIdx = 0; pa.events = [];
  sim.applyInput(A, { w: 1 });
  sim.tick();
  ok(pa.weaponIdx === 1 && !!pistolEvent('shop.equipped'), 'owned weapon: the buyer gets the equip event');
  pa.owned[2] = false; pa.x = shop.door.x + 400; pa.events = [];
  sim.applyInput(A, { w: 2 });
  sim.tick();
  ok(!pa.owned[2] && eventKeys(pa).includes('shop.locked'), 'away from the shop: the buyer is told where to buy');
}

console.log('7) snapshot and persistence');
{
  const sim = createRoomSim('SNAPV1');
  const A = sim.addPlayer('Alice', 0);
  const pa = sim._player(A);
  sim.tick();
  const crates = freshCrates(sim);
  crates.push({ x: pa.x + 200, y: pa.y, k: 4 });
  pa.armor = 55;
  const snap = sim.snapshotFor(A);
  ok(snap.me.ar === 55, 'snapshot me carries the armour');
  ok(Array.isArray(snap.crates) && snap.crates.length === 1 && snap.crates[0].k === 4 && Number.isFinite(snap.crates[0].id), 'snapshot lists nearby crates with an id');
  const row = sim.exportPlayers().find(p => p.id === A);
  ok(row.ar === 55, 'export carries the armour');
  sim.restorePlayer(A, 'Alice', 0, row);
  ok(sim._player(A).armor === 55, 'restore round-trips the armour');
  sim.restorePlayer(A, 'Alice', 0, { ...row, ar: 500 });
  ok(sim._player(A).armor === 100, 'restored armour is clamped to 100');
}

console.log(`\n${pass} ok, ${fail} fail`);
process.exit(fail ? 1 : 0);
