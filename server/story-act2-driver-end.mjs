import { playStoryToEnd } from './story-act1-driver.mjs';
import { acceptAct2Mission, driveAct2Step } from './story-act2-driver.mjs';
import { RAM_DRIVER } from './story-wreck-test-helpers.mjs';

const END_MAX_TICKS = 6000;

const WALK_TO_THE_NEXT_FIND = `(function () {
  const find = storyMission.stepState.findsLeft[0];
  if (!find) return;
  const place = storyPlace(find.place);
  player.x = place.x + 30; player.y = place.y; player.health = 100;
})()`;

const RAM_THE_TARGET = `(function () {
  const target = storyMissionTarget();
  if (!cars.includes(target)) return;
  if (!player.car) seatTestPlayerIn(placeTestCar('spawnPhone'));
  player.health = 100;
  ramCar(target);
})()`;

const STAND_BY_THE_ALLY = `(function () {
  const option = storyMission.step.options.find(candidate => candidate.id === testAlly);
  const place = storyPlace(option.place);
  player.x = place.x + 20; player.y = place.y; player.health = 100;
})()`;

const END_STEP_DRIVERS = { search: WALK_TO_THE_NEXT_FIND, wreckCars: RAM_THE_TARGET, choose: STAND_BY_THE_ALLY };

function driveEndStep(sim) {
  const script = END_STEP_DRIVERS[sim.run('storyMission.step.type')];
  if (!script) return driveAct2Step(sim);
  sim.run(script);
  return true;
}

export function playEndMission(sim, mission, ally = 'qiu') {
  if (!acceptAct2Mission(sim, mission)) return null;
  sim.run(RAM_DRIVER);
  sim.run(`var testAlly = '${ally}'`);
  return playStoryToEnd(sim, { driveStep: driveEndStep, maxTicks: END_MAX_TICKS });
}
