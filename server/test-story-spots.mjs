import { createChecker, createRuntimeSim, SAY_IRIS } from './story-runtime-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run, tick } = sim;

const FAR = -1200;
const BOARD_PATROL = { type: 'board', vehicle: 'patrolCar', place: 'bankLotCar', line: 'story.withdrawal.line1' };
const blockerStands = () => run('cars.includes(blocker)');
const storyTaxis = () => run('cars.filter(car => car.storyOwned && car.isTaxi).length');
const blockTaxiStand = (offsetX, setup = '') => {
  sim.reset();
  run(`storyProgress = markStoryDone(emptyStoryProgress(), 1); globalThis.blocker = placeTestCar('taxiStand'); ${setup}`);
  run(`putPlayerAtPlace('taxiStand', ${offsetX}); updateCamera(); tickStory()`);
};

console.log('1) an ordinary parked car on the taxi stand');
{
  blockTaxiStand(FAR);
  ok(!blockerStands() && storyTaxis() === 1, 'out of view: the parked car makes room and the taxi appears');
  blockTaxiStand(-300);
  ok(blockerStands() && storyTaxis() === 0, 'in view: the parked car never vanishes in front of the player');
  run(`putPlayerAtPlace('taxiStand', ${FAR}); updateCamera(); tickStory()`);
  ok(!blockerStands() && storyTaxis() === 1, 'it makes room as soon as the spot is out of view');
}

console.log('2) cars that are never removed');
{
  const kept = {
    'a car with a driver': "blocker.driver = 'crook'",
    'a traffic car': "blocker.role = 'traffic'",
    'the car of a daily mission': 'blocker.runVehicle = true',
    'a freight lorry': 'blocker.isFreight = true',
    'a car of the story': 'blocker.storyOwned = true',
  };
  for (const [name, setup] of Object.entries(kept)) {
    blockTaxiStand(FAR, setup);
    ok(blockerStands() && storyTaxis() === 0, `${name} stays and the taxi waits`);
  }
}

console.log('3) a parked car next to the stand');
{
  blockTaxiStand(FAR, 'blocker.y += 200');
  ok(blockerStands() && storyTaxis() === 1, 'a car that does not block the stand is left alone');
}

console.log('4) people and mission vehicles');
{
  sim.reset();
  run(`storyProgress = markStoryDone(emptyStoryProgress(), 1); globalThis.blocker = placeTestCar('sal'); putPlayerAtPlace('sal', ${FAR}); updateCamera(); tickStory()`);
  ok(!blockerStands() && run("peds.some(person => person.storyOwned && person.who === 'sal')"), 'a parked car makes room for Sal');
  sim.reset();
  run(`globalThis.blocker = placeTestCar('bankLotCar'); putPlayerAtPlace('bankLotCar', ${FAR}); updateCamera()`);
  sim.startMission([BOARD_PATROL, SAY_IRIS]);
  tick(2);
  ok(!blockerStands() && run("!!storyVehicle('patrolCar')"), 'a parked car makes room for the vehicle of a mission');
}

console.log('5) the board step wants the mission vehicle');
{
  run("seatTestPlayerIn(placeTestCar('bankLotCar'))");
  tick(5);
  ok(run('storyMission.stepIndex') === 0, 'another car does not complete the step');
  run("player.car.driver = null; player.car.role = 'parked'; seatTestPlayerIn(storyVehicle('patrolCar'))");
  tick(2);
  ok(run('storyMission.stepIndex') === 1, 'the mission vehicle does');
}

finish();
