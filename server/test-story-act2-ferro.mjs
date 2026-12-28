import { createChecker } from './story-runtime-test-helpers.mjs';
import { ACT_2_MISSIONS, checkAct2PlayThrough } from './story-act2-play-kit.mjs';
import { playFerroMission } from './story-act2-driver-ferro.mjs';

const { ok, finish } = createChecker();
const FERRO_MISSIONS = ACT_2_MISSIONS.filter(mission => mission.id >= 16 && mission.id <= 21);

ok(FERRO_MISSIONS.map(mission => mission.id).join() === '16,17,18,19,20,21', 'missions 16 to 21 are played');
const playAndCheckStars = (sim, mission) => {
  const result = playFerroMission(sim, mission);
  if (!mission.steps.some(step => step.holdStars)) return result;
  const stars = sim.run('policeOn') ? '2' : '0';
  ok(result && result.heldStarsSeen.join() === stars, `the player has ${stars} stars during the leg`);
  return result;
};

checkAct2PlayThrough(ok, FERRO_MISSIONS, playAndCheckStars);

finish();
