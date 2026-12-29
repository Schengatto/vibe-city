import { ACT_3_MISSIONS, simReadyFor } from './story-act3-play-kit.mjs';
import { acceptAct3Mission } from './story-act3-driver.mjs';
import { driveReachSteps, installRoadDriver } from './story-road-driver.mjs';

export const ELECTION_SETTINGS = [true, false].flatMap(police => [true, false].map(violence => ({ police, violence })));

const ELECTION = ACT_3_MISSIONS.find(({ id }) => id === 39);
const CAR_WAIT_TICKS = 1800;

const WARM_UP_THE_STREETS = seed => `(function () {
  reseedGameplayRandom('election' + ${seed});
  putPlayerAtPlace('veraElection');
  for (let tick = 0; tick < 120 + ${seed} * 41; tick++) { player.health = 100; update(); }
})()`;

const TAKE_THE_ELECTION_CAR = `(function () {
  const isWaiting = () => storyMission && !storyVehicle('electionCar') && downT <= 0;
  let waited = 0;
  while (waited < ${CAR_WAIT_TICKS} && isWaiting()) { update(); waited++; }
  const why = downT > 0 ? (player.health <= 0 ? 'dead' : 'arrest') : storyVehicle('electionCar') ? null : 'noCar';
  if (!why) seatTestPlayerIn(storyVehicle('electionCar'));
  return JSON.stringify({ why, waited, at: [Math.round(player.x), Math.round(player.y)], playerHealth: Math.round(player.health) });
})()`;

export function playElectionRun(settings, seed, prepare = () => {}) {
  const sim = simReadyFor(ELECTION, settings);
  sim.run('updateCoins = () => {}');
  installRoadDriver(sim);
  prepare(sim);
  sim.run(WARM_UP_THE_STREETS(seed));
  if (!acceptAct3Mission(sim, ELECTION)) return { ...settings, seed, why: 'notOffered', tick: 0, passed: false };
  const { why, waited, ...standing } = JSON.parse(sim.run(TAKE_THE_ELECTION_CAR));
  if (why) return { ...settings, seed, ...standing, why, tick: waited, passed: false };
  const run = driveReachSteps(sim);
  const passed = run.why === 'arrived' && sim.run("storyMission === null && storyEnds.at(-1).outcome === 'passed'");
  return { ...settings, seed, ...run, tick: waited + run.tick, waited, passed };
}

export function describeElectionRun(run) {
  const setting = `police ${run.police ? 'on' : 'off'}, violence ${run.violence ? 'on' : 'off'}, seed ${run.seed}`;
  if (run.passed) return `${setting}: passed at tick ${run.tick}, player ${run.playerHealth}, car ${run.carHealth}`;
  if (!run.ahead) return `${setting}: ${run.why} at tick ${run.tick} before the car was taken, place ${run.at}, player ${run.playerHealth}`;
  return `${setting}: ${run.why} (${run.failKey}) at tick ${run.tick}, step ${run.stepIndex}, place ${run.at}, player ${run.playerHealth}, `
    + `car ${run.carHealth}, still ${run.stillAtEnd} ticks at the end, stars ${run.stars}, speed ${run.speed}, cops near ${run.copsNear}, ahead: ${run.ahead.join(', ') || 'nothing'}`;
}
