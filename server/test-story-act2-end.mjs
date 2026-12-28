import { createChecker } from './story-runtime-test-helpers.mjs';
import { ACT_2_MISSIONS, checkAct2PlayThrough } from './story-act2-play-kit.mjs';
import { playEndMission } from './story-act2-driver-end.mjs';

const { ok, finish } = createChecker();
const END_MISSIONS = ACT_2_MISSIONS.filter(mission => mission.id >= 22 && mission.id <= 24);

ok(END_MISSIONS.map(mission => mission.id).join() === '22,23,24', 'missions 22 to 24 are played');
checkAct2PlayThrough(ok, END_MISSIONS, playEndMission);

finish();
