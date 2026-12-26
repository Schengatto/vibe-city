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
  return playStoryToEnd(sim, { driveStep: current => waitOnFootForTheNextCar(current) || driveAct2Step(current) });
}
