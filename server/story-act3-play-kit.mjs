import { STORY_MISSIONS } from './story-play-kit.mjs';

export { simReadyFor, checkStoryPlayThrough } from './story-play-kit.mjs';

export const ACT_3_MISSIONS = STORY_MISSIONS.filter(mission => mission.act === 3);
