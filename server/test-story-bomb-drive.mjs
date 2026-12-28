import { createChecker } from './story-runtime-test-helpers.mjs';
import { createBombSim, BOMB } from './story-bomb-test-helpers.mjs';

const DRIVE_MAX_TICKS = 6000;
const POLICE_TICKS = 600;

const { ok, finish } = createChecker();
const sim = createBombSim();
const { run } = sim;
const onTheRoad = () => run('isStoryActive() && storyMission.step.type === "reach"');
const tickEmptyStreet = () => {
  sim.tick(1);
  run('removeCarsButTheBus(); peds.length = 0');
};

console.log('1) the real bus along its route');
{
  sim.startRally();
  run('path = routePoints(bus, STORY_PLACES.busRouteEnd); pathIndex = 0');
  let armedTick = null, slowest = Infinity, widestTurn = 0;
  for (let tick = 0; tick < DRIVE_MAX_TICKS && onTheRoad(); tick++) {
    run('followPath()');
    tickEmptyStreet();
    if (!onTheRoad()) break;
    const [speed, armed, angle] = run('[Math.abs(bus.speed), bombState().armed, Math.abs(angDiff(0, bus.angle))]');
    widestTurn = Math.max(widestTurn, angle);
    if (!armed) continue;
    armedTick = armedTick ?? tick;
    slowest = Math.min(slowest, speed);
  }
  ok(run('isStoryActive() && storyMission.step.type') === 'say', 'the bus arrives');
  ok(armedTick !== null && armedTick < BOMB.armAfter, `armed by its speed at tick ${armedTick}`);
  ok(slowest >= BOMB.floor, `never under the floor once armed (slowest ${slowest.toFixed(2)})`);
  ok(widestTurn > 1.4, `the route has a turn (${widestTurn.toFixed(2)} rad)`);
}

console.log('2) against a wall with the real acceleration');
{
  sim.startRally();
  run('bus.angle = -Math.PI / 2; armBus(); bus.speed = 0; __curInput.ay = -1');
  let crashed = false;
  for (let tick = 0; tick < 300 && !crashed; tick++) {
    tickEmptyStreet();
    crashed = run('bus.hitY && bus.speed < 1');
  }
  ok(crashed, 'the bus runs into the wall');
  run('bus.speed = 0; bombState().slowTicks = 0; __curInput.ay = 1');
  let ticks = 0;
  while (ticks < BOMB.grace && run('Math.abs(bus.speed)') < BOMB.floor) { tickEmptyStreet(); ticks++; }
  ok(ticks < BOMB.grace, `over the floor again after ${ticks} ticks`);
  tickEmptyStreet();
  ok(sim.isActive() && sim.bomb().slowTicks === 0, 'with the count back to 0');
}

console.log('3) a police car head-on at speed 5');
{
  sim.startRally();
  run(`bus.y = 9000; bus.x = 17844; bus.angle = Math.PI / 2; player.x = bus.x; player.y = bus.y; armBus(); raiseStoryWanted(2);
    var police = makeParked(bus.x, 9400, -Math.PI / 2);
    applyVehicleProfile(police, 'police');
    police.role = 'police'; police.lightPhase = 0; police.maxSpeed = 5; police.speed = 5;
    cars.push(police); path = routePoints(bus, STORY_PLACES.busRouteEnd); pathIndex = 0`);
  let contacts = 0, slowTicksUnderTheFloor = 0, mostSlowTicks = 0;
  for (let tick = 0; tick < POLICE_TICKS && onTheRoad(); tick++) {
    run('followPath(); peds.length = 0; player.health = 100');
    sim.tick(1);
    if (run('!!carHit(bus, police)')) contacts++;
    if (run(`Math.abs(bus.speed) < ${BOMB.floor}`)) slowTicksUnderTheFloor++;
    mostSlowTicks = Math.max(mostSlowTicks, sim.bomb().slowTicks);
  }
  ok(mostSlowTicks === 0, `the count never starts (most ${mostSlowTicks})`);
  ok(contacts > 0, `the police car hits the bus (${contacts} ticks of contact)`);
  ok(slowTicksUnderTheFloor > BOMB.grace, `and holds it under the floor for ${slowTicksUnderTheFloor} ticks`);
  ok(sim.isActive() && run('cars.includes(bus) && !bus.exploded'), 'no explosion');
}

finish();
