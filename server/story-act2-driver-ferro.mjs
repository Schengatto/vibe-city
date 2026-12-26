import { playStoryToEnd } from './story-act1-driver.mjs';
import { acceptAct2Mission, driveAct2Step } from './story-act2-driver.mjs';

const LEAVE_THE_CAR = `(function () {
  if (!player.car) return;
  player.car.driver = null; player.car.role = 'parked'; player.car = null;
})()`;

function waitOnFootForTheNextCar(sim) {
  if (sim.run("storyMission.step.type !== 'board' || !!storyVehicle(storyMission.step.vehicle)")) return false;
  sim.run(LEAVE_THE_CAR);
  return true;
}

export function playFerroMission(sim, mission) {
  if (!acceptAct2Mission(sim, mission)) return null;
  const heldStarsSeen = new Set();
  const driveStep = current => {
    if (current.run('!!storyMission.step.holdStars')) heldStarsSeen.add(current.run('wanted'));
    return waitOnFootForTheNextCar(current) || driveAct2Step(current);
  };
  const result = playStoryToEnd(sim, { driveStep });
  return result && { ...result, heldStarsSeen: [...heldStarsSeen] };
}
