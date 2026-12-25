import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource, extractTopLevel } from './render-test-kit.mjs';
const { BUNDLE } = runtime;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function loadSim(code) {
  const context = vm.createContext(stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(BUNDLE, context, { timeout: 30000 });
  const run = expr => vm.runInContext(expr, context);
  return { run, context };
}

function loadGarageSim() {
  const sim = loadSim('ISLAND');
  sim.run(`MP = null; var driver = player;
    var shop = landmarks.find(l => l.type === 'mechanic');
    var rideCar = makeParked(shop.door.x, shop.door.y, 0);
    rideCar.driver = 'player'; rideCar.role = 'player'; rideCar.speed = 0;
    driver.car = rideCar; cars.push(rideCar); cash = 1000; wanted = 0; wantedHeat = 0; crimeCd = 0;`);
  return sim;
}

console.log('1) the island has exactly two mechanics, one per landmass; other maps have none');
{
  const { run } = loadSim('ISLAND');
  ok(run(`landmarks.filter(l => l.type === 'mechanic').length`) === 2, 'two mechanics on the island');
  const masses = run(`landmarks.filter(l => l.type === 'mechanic').map(l => spCityLandmassAt(l.x0 + 3, l.y0 + 2)).sort().join()`);
  ok(masses === run('[SP_CITY_LANDMASS.west, SP_CITY_LANDMASS.east].join()'), 'one west and one east');
  ok(run(`landmarks.filter(l => l.type === 'mechanic').every(l => l.door && Number.isFinite(l.door.x))`), 'each has a door');
  ok(loadSim('PABC12').run(`landmarks.some(l => l.type === 'mechanic')`) === false, 'a P map has no mechanic');
  ok(loadSim('GABC12').run(`landmarks.some(l => l.type === 'mechanic')`) === false, 'a G map has no mechanic');
}

console.log('2) atGarage only opens for a stopped four-wheel car on the pad');
{
  const { run } = loadGarageSim();
  ok(run('atGarage() === shop'), 'stopped car on the pad opens the garage');
  run('rideCar.speed = 3');
  ok(run('atGarage()') === null, 'garage closed at speed');
  run('rideCar.speed = 0; rideCar.x += 80');
  ok(run('atGarage()') === null, 'garage closed away from the door');
  run('rideCar.x = shop.door.x; rideCar.isBike = true');
  ok(run('atGarage()') === null, 'garage closed for a bike');
  run('rideCar.isBike = false; rideCar.isTank = true');
  ok(run('atGarage()') === null, 'garage closed for a tank');
  run('rideCar.isTank = false; var savedCar = driver.car; driver.car = null');
  ok(run('atGarage()') === null, 'garage closed on foot');
}

console.log('3) each service changes the car and charges its price');
{
  const { run } = loadGarageSim();
  ok(run('GARAGE_SERVICES.map(s => s.k + s.price).join()') === 'respray100,oil150,gun250,repair50', 'service list and prices match the spec');
  run('rideCar.health = 40; rideCar.dents = 5; rideCar.dentDamage = [9, 9, 9, 9]; rideCar.smoking = true; rideCar.burning = true');
  ok(run('buyGarageService(3)') === true, 'repair succeeds');
  ok(run('rideCar.health === 100 && rideCar.dents === 0 && rideCar.dentDamage.every(v => v === 0) && !rideCar.smoking && !rideCar.burning'), 'repair clears health, dents, smoke and fire');
  ok(run('cash') === 950, 'repair charged 50');
  ok(run('buyGarageService(1)') === true && run('rideCar.oil') === 3 && run('cash') === 800, 'oil sets 3 charges for 150');
  ok(run('buyGarageService(2)') === true && run('rideCar.gunAmmo') === 100 && run('cash') === 550, 'gun sets 100 rounds for 250');
  const colourBefore = run('rideCar.color');
  ok(run('buyGarageService(0)') === true && run('rideCar.color') !== colourBefore && run('cash') === 450, 'respray changes the colour for 100');
  ok(run('buyGarageService(7)') === false, 'an unknown row does nothing');
}

console.log('4) refusals charge nothing');
{
  const { run } = loadGarageSim();
  run('cash = 20');
  ok(run('buyGarageService(2)') === false && run('rideCar.gunAmmo') === 0 && run('cash') === 20, 'no cash: gun refused');
  ok(run('buyGarageService(0)') === false && run('cash') === 20, 'no cash: respray refused');
  run('cash = 1000');
  ok(run('buyGarageService(3)') === false && run('cash') === 1000, 'repair at full health is a no-op');
  run('rideCar.oil = 3; rideCar.gunAmmo = 100');
  ok(run('buyGarageService(1)') === false && run('buyGarageService(2)') === false && run('cash') === 1000, 'full oil and full gun are no-ops');
  run('rideCar.speed = 4');
  ok(run('buyGarageService(0)') === false && run('cash') === 1000, 'nothing is sold while moving');
}

console.log('5) respray clears the wanted level and stays deterministic');
{
  const { run } = loadGarageSim();
  run('wanted = 3; wantedHeat = 3.4; crimeCd = 400; gameEvents.enabled = true; var changes = []; gameEvents.on("wanted:change", e => changes.push(e.from + ">" + e.to))');
  ok(run('buyGarageService(0)') === true, 'respray from three stars succeeds');
  ok(run('wanted === 0 && wantedHeat === 0 && crimeCd === 0'), 'stars, heat and cooldown are zeroed');
  ok(run('changes.join()') === '3>0', 'wanted:change fires once');
  const first = loadGarageSim().run('buyGarageService(0); rideCar.color');
  const second = loadGarageSim().run('buyGarageService(0); rideCar.color');
  ok(first === second, 'same seed gives the same new colour');
}

console.log('6) the weapon key buys at the garage and equips elsewhere');
{
  const { run } = loadGarageSim();
  run('started = true; rideCar.health = 10; weaponKey(3)');
  ok(run('rideCar.health === 100 && cash === 950'), 'key 4 repairs inside the garage');
  run('weaponKey(1)');
  ok(run('rideCar.oil === 3'), 'key 2 fits oil inside the garage');
  run('rideCar.x += 200; rideCar.oil = 0; weaponKey(1)');
  ok(run('rideCar.oil === 0'), 'key 2 buys nothing outside the garage');
}

console.log('7) wiring: file lists, hooks and keys');
{
  const html = readSource('../index.html');
  ok(runtime.SIM_FILES.includes('gameplay/gameplay-garage.js') && readSource('sim-worker.js').includes("'gameplay/gameplay-garage.js'"), 'sim lists carry the garage service');
  ok(runtime.SIM_FILES.indexOf('gameplay/gameplay-garage.js') === runtime.SIM_FILES.indexOf('gameplay/gameplay-car-gun.js') + 1, 'it follows the car gun');
  for (const file of ['gameplay/gameplay-garage.js', 'render/render-garage.js', 'ui/ui-garage.js']) ok(html.includes(`<script src="js/${file}"></script>`), `index.html loads ${file}`);
  ok(/if \(atGarage\(\)\) return buyGarageService\(i\);/.test(readSource('gameplay/gameplay-player.js')), 'weaponKey checks the garage first');
  ok(/drawMechanicPads\(\);/.test(readSource('render/render-frame.js')) && /drawGaragePanel\(\);/.test(readSource('render/render-frame.js')), 'the frame draws the pads and the panel');
  ok(/garage: !!atGarage\(\)/.test(readSource('ui/hud.js')) && /atGarage\(\) \? buildGaragePicker\(\) : buildWeaponPicker\(\)/.test(readSource('ui/hud.js')), 'the touch picker has a garage mode');
  const dock = vm.runInNewContext(extractTopLevel(readSource('ui/hud.js'), 'dockSlotsFor') + '; dockSlotsFor');
  ok(dock({ inCar: true, garage: true }).weapon === true && dock({ inCar: true }).weapon === false, 'the weapon button shows in a car only at the garage');
}

console.log('9) wheel and extra digit keys never buy at the garage');
{
  const { run } = loadGarageSim();
  run('player.owned = player.owned.map(() => true); player.weaponIdx = 0; cash = 1000');
  const cycleSource = extractTopLevel(readSource('ui/hud.js'), 'cycleWeapon') + extractTopLevel(readSource('ui/hud.js'), 'nextOwnedWeapon');
  const queuedCycles = garage => {
    const spy = { queued: 0 };
    vm.runInNewContext(`${cycleSource}; cycleWeapon(1)`, {
      peaceMode: () => false, atGarage: () => garage, player: { owned: [true, true, true], weaponIdx: 0 }, queueWeaponKey: () => spy.queued++,
    });
    return spy.queued;
  };
  ok(queuedCycles({}) === 0, 'cycleWeapon queues nothing at the garage');
  ok(queuedCycles(null) === 1, 'cycleWeapon still cycles away from the garage');
  for (const index of [4, 5, 6]) ok(run(`weaponKey(${index}); cash`) === 1000, `weapon key ${index} at the garage spends nothing`);
}

console.log('10) locked runs, sleighs and survival refuse services');
{
  const { run } = loadGarageSim();
  run('var lockedRun = true; var isVehicleLockedRun = () => lockedRun; rideCar.health = 40');
  ok(run('atGarage()') === null && run('buyGarageService(3)') === false && run('cash') === 1000, 'no garage in a vehicle-locked run');
  run('lockedRun = false; rideCar.isSleigh = true');
  ok(run('atGarage()') === null, 'no garage for a sleigh');
  run('rideCar.isSleigh = false; wanted = 3; survivalRun = { ended: false }');
  ok(run('buyGarageService(0)') === false && run('wanted') === 3 && run('cash') === 1000, 'respray is refused during a survival run');
  run('survivalRun = null');
  ok(run('buyGarageService(0)') === true && run('wanted') === 0, 'respray works again outside survival');
}

console.log('11) every island mechanic door touches a road');
{
  const { run } = loadSim('ISLAND');
  ok(run(`landmarks.filter(l => l.type === 'mechanic').every(l => {
    const dx = Math.floor(l.door.x / T), dy = Math.floor(l.door.y / T);
    return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => tileAt(dx + ox, dy + oy) === ROAD);
  })`), 'door tile is, or borders, a road tile');
  ok(run(`landmarks.filter(l => l.type === 'mechanic').every(l => {
    const dx = Math.floor(l.door.x / T), dy = Math.floor(l.door.y / T);
    const inColumns = dx >= l.x0 && dx <= l.x1, inRows = dy >= l.y0 && dy <= l.y1;
    return (inColumns && (dy === l.y0 - 1 || dy === l.y1 + 1)) || (inRows && (dx === l.x0 - 1 || dx === l.x1 + 1));
  })`), 'door tile sits against a building face, never on a corner');
  ok(run(`landmarks.filter(l => l.type === 'mechanic').length`) === 2, 'both mechanics still placed');
  ok(/labelKey: 'map\.mechanic', color: '#c8d23a'/.test(readSource('render/map-place-icons.js')), 'the minimap colour is distinct from fire');
}

console.log('10) the garage is closed in multiplayer and ignores crafted input');
{
  const { run } = loadGarageSim();
  run('started = true; rideCar.health = 10; MP = players;');
  ok(run('atGarage()') === null, 'a parked car at a mechanic door opens no garage in multiplayer');
  run('weaponKey(3)');
  ok(run('rideCar.health') === 10, 'the weapon key repairs nothing in multiplayer');
  run('MP = null; cash = 1000');
  ok(run('buyGarageService("length")') === false && run('buyGarageService(1.5)') === false && run('buyGarageService(undefined)') === false, 'a non-integer service index buys nothing');
  ok(run('rideCar.health === 10 && cash === 1000'), 'rejected indexes cost nothing');
}

console.log('11) a crafted weapon value never reaches the server tick');
{
  const sim = loadSim('ISLAND');
  const id = sim.run(`__sim.addPlayer('Crafty', 0)`);
  const idArg = JSON.stringify(id);
  let threw = false;
  try {
    sim.run(`var crafty = players.find(p => p.id === ${idArg});
      var craftyShop = landmarks.find(l => l.type === 'mechanic');
      var craftyCar = makeParked(craftyShop.door.x, craftyShop.door.y, 0);
      craftyCar.driver = 'player'; craftyCar.role = 'player'; craftyCar.speed = 0; craftyCar.owner = crafty.id;
      crafty.car = craftyCar; cars.push(craftyCar); crafty.cash = 1000;`);
    for (const crafted of ['length', '1', 1.5, -1, 99, null, {}, [1]]) {
      sim.run(`__sim.applyInput(${idArg}, { w: ${JSON.stringify(crafted)} }); for (let i = 0; i < 3; i++) __sim.tick();`);
    }
  } catch (error) { threw = true; }
  ok(!threw, 'crafted weapon values do not throw and the room keeps ticking');
  ok(sim.run('crafty.input.weapon') === null && sim.run('crafty.cash') === 1000, 'crafted weapon values buy nothing');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
