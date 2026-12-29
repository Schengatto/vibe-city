import { STORY_MISSIONS } from './story-play-kit.mjs';

export { simReadyFor, checkStoryPlayThrough as checkAct2PlayThrough } from './story-play-kit.mjs';

export const ACT_2_MISSIONS = STORY_MISSIONS.filter(mission => mission.act === 2);
