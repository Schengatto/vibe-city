import { createRequire } from 'node:module';
import { createUiSim } from './story-ui-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');

export const BLOCKADE_STEP = STORY_MISSIONS.find(mission => mission.id === 19).steps[0];
export const CLOSED_ROW = [-46, 0, 46];

export const BLOCKADE_DRIVER = `
  var blockadeCars = [], blockadeOpenTicks = 0;
  const blockadeSlots = ${JSON.stringify(CLOSED_ROW)};
  function leaveTestCarAt(x, y, angle = 0) {
    const car = player.car;
    Object.assign(car, { x, y, angle, speed: 0, kvx: 0, kvy: 0, kox: 0, koy: 0, koa: 0, driver: null, role: 'parked' });
    player.car = null;
    return car;
  }
  function standBesideTheBlock() {
    const zone = STORY_PLACES.portBlock;
    player.x = zone.x - 100; player.y = zone.y; player.health = 100;
  }
  function isBlockadeCarInPlace(car, slot) {
    const zone = STORY_PLACES.portBlock;
    return !!car && cars.includes(car) && !car.exploded && dist(car.x, car.y, zone.x + blockadeSlots[slot], zone.y) < 12;
  }
  function getIntoBlockadeCar(slot) {
    if (!cars.includes(blockadeCars[slot]) || blockadeCars[slot].exploded) {
      blockadeCars[slot] = makeParked(player.x, player.y - 300, 0);
      cars.push(blockadeCars[slot]);
    }
    seatTestPlayerIn(blockadeCars[slot]);
  }
  function driveBlockade(repairTicks) {
    const zone = STORY_PLACES.portBlock;
    if (player.car) leaveTestCarAt(zone.x + blockadeSlots[blockadeCars.indexOf(player.car)], zone.y);
    standBesideTheBlock();
    const slot = blockadeSlots.findIndex((offset, index) => !isBlockadeCarInPlace(blockadeCars[index], index));
    if (slot < 0) { blockadeOpenTicks = 0; return; }
    blockadeOpenTicks++;
    if (blockadeCars[slot] && blockadeCars.length === blockadeSlots.length && blockadeOpenTicks < repairTicks) return;
    getIntoBlockadeCar(slot);
  }
`;

const UNIT_HELPERS = `
  var blockade = () => storyMission.stepState;
  var parkedByCity = (offsetX, offsetY = 0, angle = 0) => {
    const car = makeParked(STORY_PLACES.portBlock.x + offsetX, STORY_PLACES.portBlock.y + offsetY, angle);
    cars.push(car);
    return car;
  };
  var driveInto = (offsetX, offsetY = 0, angle = 0, car = parkedByCity(400)) => {
    const zone = STORY_PLACES.portBlock;
    seatTestPlayerIn(car);
    tickStory();
    leaveTestCarAt(zone.x + offsetX, zone.y + offsetY, angle);
    standBesideTheBlock();
    return car;
  };
  var closeTheRoad = () => blockadeSlots.map(offset => driveInto(offset));
  var tickStoryTimes = count => { for (let spent = 0; spent < count; spent++) tickStory(); };
`;

export function createBlockadeSim(options) {
  const sim = createUiSim(options);
  sim.run(BLOCKADE_DRIVER + UNIT_HELPERS);
  sim.startBlockade = (changes = {}, nextSteps = []) => {
    sim.reset();
    sim.run('blockadeCars = []; blockadeOpenTicks = 0');
    sim.startMission([{ ...BLOCKADE_STEP, hunters: 0, ...changes }, ...nextSteps]);
    sim.run('standBesideTheBlock()');
  };
  return sim;
}
