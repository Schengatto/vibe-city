import { createChaseSim } from './story-chase-test-helpers.mjs';

export const chasedStep = (place, chased = { cars: 2 }, extra = {}) => ({ type: 'reach', place, chased, line: 'story.salsBill.line1', ...extra });

const CHASED_HELPERS = `
  var chaseList = () => storyMission.chase.hunterCars;
  var roadToPlayer = car => storyRoadDistance(storyRouteTo(player.x, player.y), car.x, car.y);
  var isUnflagged = car => STORY_ENTITY_FLAGS.every(flag => !car[flag]) && !car.storyDrive;
`;

export function createChasedSim(options) {
  const sim = createChaseSim(options);
  sim.run(CHASED_HELPERS);
  sim.hold = ticks => sim.run(`holdPlayerAndTick(${ticks}, null)`);
  sim.startChase = (steps, x = 4256, y = 3260) => {
    sim.reset();
    sim.run(`putPlayerOnRoad(${x}, ${y})`);
    sim.startMission(steps);
  };
  return sim;
}
