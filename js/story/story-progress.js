const STORY_CHOICES = { ally: ['qiu', 'ferro'] };

function emptyStoryProgress() {
  return { done: [], choices: {} };
}

function storyIsPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function storyCatalogue() {
  if (typeof STORY_MISSIONS !== 'undefined') return { missions: STORY_MISSIONS, total: STORY_TOTAL };
  const catalogue = require('./story-missions.js');
  return { missions: catalogue.STORY_MISSIONS, total: catalogue.STORY_TOTAL };
}

function storyIsValidMissionId(id) {
  return Number.isInteger(id) && id >= 1 && id <= storyCatalogue().total;
}

function storyCleanDone(done) {
  if (!Array.isArray(done)) return [];
  return [...new Set(done.filter(storyIsValidMissionId))].sort((a, b) => a - b);
}

function storyIsAllowedChoice([key, id]) {
  return !Object.prototype.hasOwnProperty.call(STORY_CHOICES, key) || STORY_CHOICES[key].includes(id);
}

function storyCleanChoices(choices) {
  if (!storyIsPlainObject(choices)) return {};
  return Object.fromEntries(Object.entries(choices).filter(storyIsAllowedChoice));
}

function cleanStoryProgress(raw) {
  if (!storyIsPlainObject(raw)) return emptyStoryProgress();
  return {
    done: storyCleanDone(raw.done),
    choices: storyCleanChoices(raw.choices)
  };
}

function availableStoryMissions(progress, missions = storyCatalogue().missions) {
  return missions.filter(mission => !progress.done.includes(mission.id)
    && mission.after.every(id => progress.done.includes(id)));
}

function markStoryDone(progress, id, choice) {
  const picked = choice ? { [choice.key]: choice.id } : {};
  return { done: storyCleanDone([...progress.done, id]), choices: { ...progress.choices, ...picked } };
}

function isStoryActComplete(progress, act, missions = storyCatalogue().missions) {
  const required = missions.filter(mission => mission.act === act && !mission.optional);
  return required.length > 0 && required.every(mission => progress.done.includes(mission.id));
}

if (typeof module !== 'undefined') {
  module.exports = {
    emptyStoryProgress, cleanStoryProgress, availableStoryMissions, markStoryDone, isStoryActComplete
  };
}
