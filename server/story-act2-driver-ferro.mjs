import { playStoryToEnd } from './story-act1-driver.mjs';
import { acceptAct2Mission, driveAct2Step } from './story-act2-driver.mjs';
import { BLOCKADE_DRIVER } from './story-blockade-test-helpers.mjs';

const BLOCKADE_REPAIR_TICKS = 600;
const BLOCKADE_MAX_TICKS = 12000;

const LEAVE_THE_CAR = `(function () {
  if (!player.car) return;
  player.car.driver = null; player.car.role = 'parked'; player.car = null;
})()`;

function waitOnFootForTheNextCar(sim) {
  if (sim.run("storyMission.step.type !== 'board' || !!storyVehicle(storyMission.step.vehicle)")) return false;
  sim.run(LEAVE_THE_CAR);
  return true;
}

function holdTheBlock(sim) {
  if (sim.run("storyMission.step.type !== 'blockade'")) return false;
  sim.run(`driveBlockade(${BLOCKADE_REPAIR_TICKS})`);
  return true;
}

export function playFerroMission(sim, mission) {
  if (!acceptAct2Mission(sim, mission)) return null;
  sim.run(BLOCKADE_DRIVER);
  const heldStarsSeen = new Set();
  const driveStep = current => {
    if (current.run('!!storyMission.step.holdStars')) heldStarsSeen.add(current.run('wanted'));
    return holdTheBlock(current) || waitOnFootForTheNextCar(current) || driveAct2Step(current);
  };
  const result = playStoryToEnd(sim, { driveStep, maxTicks: BLOCKADE_MAX_TICKS });
  return result && { ...result, heldStarsSeen: [...heldStarsSeen] };
}
