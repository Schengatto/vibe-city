import vm from 'node:vm';
import runtime from './sim-runtime.js';
import { readSource } from './render-test-kit.mjs';
const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function parkAt(car, x, y) {
  car.x = x; car.y = y; car.angle = 0; car.speed = 0; car.role = 'parked'; car.edge = null;
}
function pressEnter(sim, id) {
  sim.applyInput(id, { b: 4 });
  sim.tick();
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const eventKeys =(sim, id) => (sim.snapshotFor(id).me.ev || []).map(e => e.k);

console.log('a player on foot steals the car a rival is driving');
const sim = createRoomSim('STEAL1');
const victimId = sim.addPlayer('Victim', 0);
const thiefId = sim.addPlayer('Thief', 1);
const victim = sim._player(victimId), thief = sim._player(thiefId);
const cars = sim._cars();
const stolenCar = cars.find(c => !c.driver);
parkAt(stolenCar, victim.x, victim.y);
pressEnter(sim, victimId);
ok(victim.car === stolenCar && stolenCar.owner === victimId, 'the victim drives the car');

for (const c of cars) if (c !== stolenCar && c.driver !== 'player') parkAt(c, stolenCar.x + 3000, stolenCar.y);
thief.x = stolenCar.x + 30; thief.y = stolenCar.y;
pressEnter(sim, thiefId);
ok(thief.car === stolenCar, 'the thief is at the wheel');
ok(stolenCar.driver === 'player' && stolenCar.owner === thiefId, 'the car now belongs to the thief');
ok(victim.car === null, 'the victim is on foot');
ok(victim.downT === 0 && victim.health === 100, 'the victim is thrown out unhurt');
ok(dist(victim, stolenCar) > 20, 'the victim lands beside the car');
ok(sim.snapshotFor(victimId).me.car === null, 'the victim snapshot reports no driven car');
ok(victim.fallT > 0, 'the victim is thrown to the ground');
const victimView = sim.snapshotFor(thiefId).players.find(p => p.id === victimId);
ok(victimView && typeof victimView.fa === 'number', 'rivals see the victim lying on the ground');

console.log('both players are told who stole what');
const sim2 = createRoomSim('STEAL2');
const ownerId = sim2.addPlayer('Owner', 0), robberId = sim2.addPlayer('Robber', 1);
const owner = sim2._player(ownerId), robber = sim2._player(robberId);
const cars2 = sim2._cars();
const car2 = cars2.find(c => !c.driver);
parkAt(car2, owner.x, owner.y);
pressEnter(sim2, ownerId);
for (const c of cars2) if (c !== car2 && c.driver !== 'player') parkAt(c, car2.x + 3000, car2.y);
sim2.snapshotFor(ownerId); sim2.snapshotFor(robberId);
robber.x = car2.x - 30; robber.y = car2.y;
pressEnter(sim2, robberId);
ok(eventKeys(sim2, ownerId).includes('pvp.carStolen'), 'the owner gets the car-stolen toast');
ok(eventKeys(sim2, robberId).includes('pvp.stoleCar'), 'the robber gets the stole-car toast');

console.log('the victim can take the car back once standing, and a driver pressing E just exits');
pressEnter(sim2, ownerId);
ok(owner.car === null && robber.car === car2, 'the owner cannot grab the car while lying on the ground');
for (let i = 0; i < 36; i++) sim2.tick();
pressEnter(sim2, ownerId);
ok(owner.car === car2 && robber.car === null && car2.owner === ownerId, 'the owner steals the car back');
pressEnter(sim2, ownerId);
ok(owner.car === null && car2.driver === null, 'the owner steps out and leaves the car parked');

console.log('client: the nearest rival car is offered only in authoritative multiplayer');
const rivalCar = { x: 40, y: 0, driver: 'net' };
const clientContext = vm.createContext({
  dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
  net: { authoritative: true, players: new Map([['p1', { car: rivalCar, down: false }], ['p2', { car: { x: 10, y: 0 }, down: true }]]) },
});
vm.runInContext(readSource('ui/hud.js').split('\nfunction isEmergencyVehicle')[0] + '\n' + readSource('net/net-events.js'), clientContext);
const nearestRival = (x, y) => vm.runInContext(`netNearestRivalCar(${x}, ${y})`, clientContext);
ok(nearestRival(0, 0) === rivalCar, 'a rival car within 52 px is offered, a downed rival is skipped');
ok(nearestRival(200, 0) === null, 'a rival car out of reach is not offered');
clientContext.net.authoritative = false;
ok(nearestRival(0, 0) === null, 'no rival car is offered without an authoritative server');

console.log(`\n${fail ? '❌' : '✅'}  ${pass} ok, ${fail} fail`);
process.exit(fail ? 1 : 0);
