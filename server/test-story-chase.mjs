import { createChecker } from './story-runtime-test-helpers.mjs';
import { createChaseSim } from './story-chase-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createChaseSim();
const { run, tick } = sim;

console.log('1) respray');
{
  sim.startRespray();
  const car = 'storyVehicle("armoredVan")';
  const colorBefore = run(`${car}.color`);
  run('placeCarAtMissionGarage(2, 0)');
  tick(3);
  ok(run('storyMission.stepIndex') === 0, 'a moving car on the pad does not respray');
  run('placeCarAtMissionGarage(0, 61)');
  tick(1);
  ok(run('storyMission.stepIndex') === 0 && run('wanted') === 3, 'a car 61 px from the pad does not respray');
  run('placeCarAtMissionGarage(0, 59)');
  tick(1);
  ok(run('storyMission.stepIndex') === 1, 'the step completes at 59 px with the car stopped');
  ok(run(`hexColorDistance(${car}.color, '${colorBefore}')`) > 140, 'the new colour is far from the old one');
  ok(run('CAR_COLORS.every(color => hexColorDistance(storyResprayColor({ color }), color) > 140)'), 'every car colour gets a far colour');
  ok(run('wanted') === 0, 'the three stars are gone');
  ok(run('cash') === 0, 'no cash changes');
}
{
  sim.startRespray();
  run('placeCarAtMissionGarage(0, 300)');
  const other = run('placeTestCar("salGarage"); cars.length - 1');
  run(`seatTestPlayerIn(cars[${other}])`);
  const colorBefore = run(`cars[${other}].color`);
  tick(5);
  ok(run('storyMission.stepIndex') === 0 && run('wanted') === 3, 'another car on the pad does nothing');
  ok(run(`cars[${other}].color`) === colorBefore, 'the other car keeps its colour');
}

console.log('2) hunters spawn');
{
  sim.reset();
  ok(run('spawnStoryHunters(2).length') === 0, 'no hunters without a mission');
  sim.startEscape(0, 0);
  ok(run('spawnStoryHunters(5).length') === 2 && run('spawnStoryHunters(5).length') === 0, 'never more than two hunters');
  const spots = run('huntersNow().map(car => ({ far: distanceToPlayer(car), rail: distanceFromRail(car) }))');
  ok(spots.length === 2 && spots.every(spot => spot.far >= 500 && spot.far <= 900), 'each spawn is 500 to 900 px from the player');
  ok(spots.every(spot => spot.rail < 40), 'each spawn is on a road');
  ok(run('huntersNow().every(car => car.maxSpeed === 6 && !car.getawayArmed && storyMission.actors.cars.includes(car))'), 'hunters are fast, unarmed and tracked');
  const hunterRoutes = run('new Set(huntersNow().map(car => car.storyDrive.route)).size');
  ok(hunterRoutes === 1 && run('routeCallFrames.length') === 1, 'the hunters share one route');
}

console.log('3) the step spawns, retries and does not replace wrecks');
{
  sim.startEscape(0, 0);
  tick(300);
  ok(run('routeCallFrames.length') === 0 && run('huntersNow().length') === 0, 'no hunters, no route');
  sim.startEscape(1, 2);
  tick(1);
  ok(run('huntersNow().length') === 2, 'two hunters appear in the first tick');
  run('huntersNow()[0].exploded = true; huntersNow()[0].health = 0');
  run('holdPlayerAndTick(240, null)');
  ok(run('storyMission.stepState.hunterCars.length') === 2, 'the wreck is not replaced');
  ok(run('cars.filter(car => car.storyDrive && car.storyDrive.mode === "hunt" && !car.exploded).length') <= 1, 'at most one living hunter is left');
}

console.log('4) the chase');
{
  sim.startEscape(0, 2);
  const closest = run('closestHunterDistance(1200)');
  ok(closest < 100, `a hunter gets within 100 px of a player standing on a road (closest ${Math.round(closest)})`);
  ok(run('huntersNow().every(car => car.edge !== null && distanceFromRail(car) < 60)'), 'hunters stay on the rails');
  sim.startEscape(0, 2);
  const points = [[4256, 3260], [5032, 4946], [3282, 3144]];
  for (let spent = 0; spent < 1200; spent += 30) {
    const [x, y] = points[(spent / 30) % points.length];
    run(`putPlayerOnRoad(${x}, ${y}); holdPlayerAndTick(30, null)`);
  }
  const frames = run('routeCallFrames');
  ok(frames.length >= 2, `the route is refreshed when the player changes road (${frames.length} calls)`);
  ok(frames.every((frame, index) => index === 0 || frame - frames[index - 1] >= 120), 'never more than one route in 120 ticks');
}

console.log('5) driving rules');
{
  sim.startEscape(0, 0);
  run('putPlayerOnRoad(4256, 3260)');
  const spot = run('nearestRoadSpot(player.x, player.y)');
  const ahead = run(`(() => {
    const hunter = hunterOnRoad(${spot.edgeIndex}, 0.4);
    const blocker = makeTrafficCar(${spot.edgeIndex}, hunter.ed, 0.4);
    blocker.x = hunter.x + hunter.dir.x * 80; blocker.y = hunter.y + hunter.dir.y * 80;
    cars.push(blocker); blocker.speed = 0;
    const capWithBlocker = getawaySpeedCap(hunter, edges[hunter.edge]);
    for (let index = 0; index < 8; index++) { blocker.speed = 0; driveStoryCar(hunter); }
    return { capWithBlocker, speed: hunter.speed };
  })()`);
  ok(ahead.capWithBlocker < 3 && ahead.speed > ahead.capWithBlocker + 1, `a hunter does not brake for the car ahead (cap ${ahead.capWithBlocker.toFixed(2)}, speed ${ahead.speed.toFixed(2)})`);
  const slowed = run(`speedAfterJunctionSlowdown(${spot.edgeIndex}, 0.7)`);
  ok(slowed < 6 && run(`speedAfterJunctionSlowdown(${spot.edgeIndex}, 1)`) === 6, `a hunter still slows for a junction (${slowed.toFixed(2)})`);
  ok(run('(() => { const hunter = huntersNow().at(-1); hunter.health = Math.floor(hunter.getawayFullHealth * 0.3); hunter.speed = 5; driveStoryCar(hunter); return hunter.speed === 0; })()'), 'a disabled hunter stops');
}

console.log('6) end of the step');
{
  sim.startEscape(2, 2);
  run('holdPlayerAndTick(200, null)');
  const created = run('storyMission.stepState.hunterCars.length');
  const own = run('storyMission.stepState.hunterCars.map(car => car.storyDrive.ownDrive.maxSpeed)');
  ok(created === 2 && own.every(speed => speed !== 6), 'two hunters with their own speed noted');
  run('seatTestPlayerIn(storyMission.stepState.hunterCars[1])');
  run('var hunterList = storyMission.stepState.hunterCars.slice()');
  run('quitStory()');
  ok(run('hunterList.every(car => !car.storyOwned && !car.storyDrive)'), 'released hunters carry no story flag');
  ok(run('hunterList[0].maxSpeed') === own[0] && run('hunterList[1].maxSpeed') === own[1], 'hunters, also the one the player entered, get their own speed back');
  ok(run('hunterList.every(car => !cars.includes(car) || car.driver === "player" || (car.role === "traffic" && !car.getawayArmed))'), 'hunters are gone or normal traffic');
  ok(run('liveStoryEntities().length === 0'), 'no story entity is left');
}
{
  sim.startEscape(2, 2);
  run('holdPlayerAndTick(60, null)');
  run('putPlayerAtPlace("chinatown"); player.car = null');
  tick(1);
  ok(run('storyMission && storyMission.stepIndex') === 1, 'the escape step is done at Chinatown');
  ok(run('storyMission.actors.cars.length === 0 && storyMission.actors.people.length === 0'), 'hunters and gunmen are released at once, not at the end of the mission');
  ok(run('!peds.some(ped => ped.storyHome) && huntersNow().length === 0'), 'no gunman or hunter remains during the closing speech');
}

console.log('7) livery and pad');
{
  run('quitStory()');
  const vanFills = color => run(`recordPaint(Object.assign(makeServiceCar('bank', { x: 0, y: 0, angle: 0 }), { color: '${color}' }))`);
  const grey = vanFills('#8a8f9a'), red = vanFills('#d23a3a');
  ok(JSON.stringify(grey) !== JSON.stringify(red), 'the armoured livery depends on the car colour');
  ok(grey.includes(run("shade('#8a8f9a', -0.35)")), 'the original van keeps its dark body');
  const padsDuring = steps => {
    sim.reset();
    sim.startMission(steps, { vehicleKey: 'armoredVan', carPlace: 'salGarage', reward: 0 });
    run('padCalls.length = 0; camX = STORY_PLACES.salGarage.x - 100; camY = STORY_PLACES.salGarage.y - 100; vw = 400; vh = 400; drawStoryWorld()');
    return run('padCalls.length');
  };
  ok(padsDuring([{ type: 'respray', place: 'salGarage', vehicle: 'armoredVan', line: 'x' }]) === 1, 'the pad is drawn during a respray step');
  ok(padsDuring([{ type: 'reach', place: 'salGarage', line: 'x' }]) === 1, 'the pad is drawn during a reach step at the garage');
  ok(padsDuring([{ type: 'reach', place: 'sal', line: 'x' }]) === 0, 'no pad during another step');
  sim.reset();
  run('padCalls.length = 0; drawStoryWorld()');
  ok(run('padCalls.length') === 0, 'no pad outside a mission');
}

console.log('8) violence off');
{
  const quiet = createChaseSim({ violence: false });
  quiet.startEscape(0, 2);
  quiet.run('holdPlayerAndTick(600, null)');
  ok(quiet.run('bullets.length') === 0 && quiet.run('cars.every(car => !car.getawayArmed)'), 'no shots with violence off');
}

console.log('9) a road limit and a given state');
{
  const roadOfNew = maxRoad => Math.round(run(`(() => {
    const [car] = spawnStoryHunters(1, ${maxRoad}, {});
    return storyRoadDistance(storyRouteTo(player.x, player.y), car.x, car.y);
  })()`));
  sim.startEscape(0, 0, 17844, 6492);
  ok(run('var ownState = {}; spawnStoryHunters(2, Infinity, ownState).length === 2 && ownState.hunterCars.length === 2'), 'the given state holds the new hunters');
  ok(run('storyMission.stepState.hunterCars.length') === 0, 'the state of the step is untouched');
  sim.startEscape(0, 0, 17844, 6492);
  ok(roadOfNew('Infinity') > 2400, 'without a limit the first spot is far by road');
  sim.startEscape(0, 0, 17844, 6492);
  const limited = roadOfNew(2400);
  ok(limited <= 2400, `with a limit of 2400 px the hunter is ${limited} px by road`);
  ok(run('spawnStoryHunters(1, 100, {}).length') === 0, 'no spot within 100 px by road, no hunter');
}

finish();
