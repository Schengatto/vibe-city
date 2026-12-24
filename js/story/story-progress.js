function emptyStoryProgress() {
  return { done: [], choices: {} };
}

function storyIsPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function storyIsValidMissionId(id) {
  return Number.isInteger(id) && id >= 1 && id <= STORY_TOTAL;
}

function storyCleanDone(done) {
  if (!Array.isArray(done)) return [];
  return [...new Set(done.filter(storyIsValidMissionId))].sort((a, b) => a - b);
}

function cleanStoryProgress(raw) {
  if (!storyIsPlainObject(raw)) return emptyStoryProgress();
  return {
    done: storyCleanDone(raw.done),
    choices: storyIsPlainObject(raw.choices) ? { ...raw.choices } : {}
  };
}

function availableStoryMissions(progress, missions = STORY_MISSIONS) {
  return missions.filter(mission => !progress.done.includes(mission.id)
    && mission.after.every(id => progress.done.includes(id)));
}

function markStoryDone(progress, id) {
  return { done: storyCleanDone([...progress.done, id]), choices: { ...progress.choices } };
}

function isStoryActComplete(progress, act, missions = STORY_MISSIONS) {
  const required = missions.filter(mission => mission.act === act && !mission.optional);
  return required.length > 0 && required.every(mission => progress.done.includes(mission.id));
}

if (typeof module !== 'undefined') {
  module.exports = {
    emptyStoryProgress, cleanStoryProgress, availableStoryMissions, markStoryDone, isStoryActComplete
  };
}
