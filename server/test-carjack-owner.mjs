import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('CARJACK1', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);

run(`
  var thief = makeSimPlayer('Thief', 0);
  players.push(thief);
  player = thief;
  var longestEdgeIndex = () => edges.reduce((best, edge, index) => edge.len > edges[best].len ? index : best, 0);
  var withClearLine = action => { const realLineClear = lineClear; lineClear = () => true; try { return action(); } finally { lineClear = realLineClear; } };
  var reset = () => { cars.length = 0; peds.length = 0; bullets.length = 0; thief.car = null; thief.events = []; thief.downT = 0; violenceOn = true; };
  var stolenCarOnRoad = () => {
    const car = makeTrafficCar(longestEdgeIndex(), 1, 0.4);
    car.speed = 0; cars.push(car);
    return car;
  };
  var thiefDrives = car => { thief.car = car; car.driver = 'player'; car.owner = thief.id; car.role = 'player'; thief.x = car.x; thief.y = car.y; };
  var ownerBeside = (car, reaction, gap) => {
    const owner = makePed(car.x, car.y + gap, 'civ');
    Object.assign(owner, { stolenCar: car, carjackReaction: reaction, angryT: 600, shootCd: 0, armed: reaction === 'gun' });
    peds.push(owner);
    return owner;
  };
`);

console.log('1) the reaction depends on the roll and on the uniform');
const reactions = run(`(() => {
  reset();
  const civilian = makePed(0, 0, 'civ'), cop = Object.assign(makePed(0, 0, 'civ'), { copDress: true });
  const pick = (owner, roll) => pickCarjackReaction(owner, roll);
  const realPeaceMode = peaceMode;
  peaceMode = () => true;
  const peacefulGun = pick(civilian, 0.05);
  peaceMode = realPeaceMode;
  return { gun: pick(civilian, 0.05), flee: pick(civilian, 0.3), reclaim: pick(civilian, 0.8), copGun: pick(cop, 0.3), peacefulGun };
})()`);
ok(reactions.gun === 'gun', 'a low roll arms the civilian owner');
ok(reactions.flee === 'flee' && reactions.reclaim === 'reclaim', 'the other rolls split between fleeing and reclaiming');
ok(reactions.copGun === 'gun', 'a thrown-out cop draws the pistol far more often');
ok(reactions.peacefulGun === 'reclaim', 'peace mode turns the pistol into a reclaim');

console.log('2) the thrown-out driver remembers the stolen car and reacts when getting up');
const getUp = run(`(() => {
  reset();
  const car = stolenCarOnRoad();
  thief.x = car.x; thief.y = car.y - 30;
  tossDriver(car);
  const owner = peds[peds.length - 1];
  const remembers = owner.stolenCar === car && owner.getsUp;
  owner.koT = 1;
  updatePed(owner);
  const reaction = owner.carjackReaction;
  const committed = reaction === 'flee' ? owner.panic > 0 && owner.angryT === 0 : owner.angryT > 0;
  const runner = makePed(thief.x + 30, thief.y, 'civ');
  fleeFromThief(runner);
  const awayFromThief = runner.dir.x * (runner.x - thief.x) + runner.dir.y * (runner.y - thief.y) > 0;
  return { remembers, reaction, committed, panic: runner.panic, awayFromThief };
})()`);
ok(getUp.remembers, 'tossDriver stores the stolen car on the owner');
ok(['flee', 'reclaim', 'gun'].includes(getUp.reaction) && getUp.committed, 'getting up starts one of the three reactions');
ok(getUp.panic > 0 && getUp.awayFromThief, 'a fleeing owner panics and runs away from the thief');

console.log('3) a reclaiming owner pulls the thief out of a slow car and drives off');
const pulled = run(`(() => {
  reset();
  const car = stolenCarOnRoad();
  thiefDrives(car);
  const owner = ownerBeside(car, 'reclaim', 20);
  updatePed(owner);
  return { thiefOut: thief.car === null && thief.fallT === PLAYER_FALL_FRAMES, role: car.role, driver: car.driver, ownerGone: peds.indexOf(owner) < 0,
           toast: thief.events.some(event => event.k === 'veh.reclaimed') };
})()`);
ok(pulled.thiefOut && pulled.toast, 'the thief is thrown to the ground and is told why');
ok(pulled.role === 'traffic' && pulled.driver === null && pulled.ownerGone, 'the owner gets back in and the car rejoins traffic');

console.log('4) a fast car cannot be reclaimed');
const fast = run(`(() => {
  reset();
  const car = stolenCarOnRoad();
  thiefDrives(car); car.speed = 4;
  const owner = ownerBeside(car, 'reclaim', 20);
  updatePed(owner);
  return { stillDriving: thief.car === car, ownerStays: peds.indexOf(owner) >= 0 };
})()`);
ok(fast.stillDriving && fast.ownerStays, 'the thief keeps a car that is moving');

console.log('5) an abandoned car is taken back without a fight');
const abandoned = run(`(() => {
  reset();
  const car = stolenCarOnRoad();
  car.role = 'parked'; car.driver = null;
  const owner = ownerBeside(car, 'reclaim', 20);
  updatePed(owner);
  return { role: car.role, ownerGone: peds.indexOf(owner) < 0 };
})()`);
ok(abandoned.role === 'traffic' && abandoned.ownerGone, 'the owner drives the parked car away');

console.log('6) the owner gives up when the car is destroyed');
const wrecked = run(`(() => {
  reset();
  const car = stolenCarOnRoad();
  car.exploded = true;
  const owner = ownerBeside(car, 'reclaim', 20);
  updatePed(owner);
  return { angry: owner.angryT, reaction: owner.carjackReaction };
})()`);
ok(wrecked.angry === 0 && wrecked.reaction === null, 'no car to take back: the owner calms down');

console.log('7) an armed owner shoots at the thief and shows the pistol');
const armed = run(`(() => {
  reset();
  const car = stolenCarOnRoad();
  thief.x = car.x + 200; thief.y = car.y;
  const owner = ownerBeside(car, 'gun', 0);
  withClearLine(() => updatePed(owner));
  const enemyBullets = bullets.filter(bullet => !bullet.fromPlayer).length;
  return { enemyBullets, cooldown: owner.shootCd, payloadArmed: pedPayload(owner).ar };
})()`);
ok(armed.enemyBullets === 1 && armed.cooldown > 0, 'one shot, then a cooldown');
ok(armed.payloadArmed === true, 'the snapshot tells clients the owner holds a gun');

const disarmed = run(`(() => {
  reset();
  const car = stolenCarOnRoad();
  thief.x = car.x + 200; thief.y = car.y;
  const owner = ownerBeside(car, 'gun', 0);
  owner.angryT = 1;
  withClearLine(() => updatePed(owner));
  return { armed: owner.armed, bullets: bullets.length, payloadArmed: pedPayload(owner).ar };
})()`);
ok(!disarmed.armed && disarmed.bullets === 0 && disarmed.payloadArmed === false, 'when the rage ends the owner puts the pistol away');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
