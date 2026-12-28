import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createChecker } from './story-runtime-test-helpers.mjs';
import { missingFrom, placeKeysOf, stepVariants, textKeysOf, vehicleKeysOf } from './story-data-names.mjs';

const require = createRequire(import.meta.url);
const { STORY_MISSIONS } = require('../js/story/story-missions.js');
const { STORY_PLACES, STORY_VEHICLES } = require('../js/story/story-places.js');
const { availableStoryMissions, isStoryActComplete } = require('../js/story/story-progress.js');
const strings = new Function('localStorage', 'navigator', 'document',
  fs.readFileSync(new URL('../js/core/i18n.js', import.meta.url), 'utf8') + '\n;return STR;')(
  { getItem: () => null, setItem() {} }, { language: 'en' }, undefined);

const { ok, finish } = createChecker();
const LINE_LIMIT = 48;
const ACT_2_MISSIONS = STORY_MISSIONS.filter(mission => mission.act === 2);

const clockOf = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
console.log('1) every name in the data exists');
ok(ACT_2_MISSIONS.length > 0, `act 2 has ${ACT_2_MISSIONS.length} missions`);
for (const mission of ACT_2_MISSIONS) {
  const missingPlaces = missingFrom(placeKeysOf(mission), STORY_PLACES);
  const missingVehicles = missingFrom(vehicleKeysOf(mission), STORY_VEHICLES);
  const missingMissions = mission.after.filter(id => !STORY_MISSIONS.some(other => other.id === id));
  ok(!missingPlaces.length, `mission ${mission.id}: every place exists ${missingPlaces}`);
  ok(!missingVehicles.length, `mission ${mission.id}: every vehicle exists ${missingVehicles}`);
  ok(mission.after.length > 0 && !missingMissions.length, `mission ${mission.id}: every mission it waits for exists ${missingMissions}`);
  for (const language of ['en', 'it']) {
    const missingTexts = missingFrom(textKeysOf(mission), strings[language]);
    ok(!missingTexts.length, `mission ${mission.id}: every ${language} text exists ${missingTexts}`);
  }
}

console.log('2) the line with the hit count fits');
const stepsWithHits = ACT_2_MISSIONS.flatMap(stepVariants).filter(step => step.hits);
for (const language of ['en', 'it']) {
  for (const { line, hits } of stepsWithHits) {
    const count = strings[language]['story.hits'].replace('{count}', hits.allowed).replace('{allowed}', hits.allowed);
    const complete = `${strings[language][line]}. ${count}`;
    ok(complete.length <= LINE_LIMIT, `${language}: "${complete}" is ${complete.length} characters, at most ${LINE_LIMIT}`);
  }
}

console.log('3) the line with the crate count and the time fits');
const stepsWithCrates = ACT_2_MISSIONS.flatMap(stepVariants).filter(step => step.crates);
for (const language of ['en', 'it']) {
  for (const { line, crates } of stepsWithCrates) {
    const longestTime = `${Math.floor(Math.max(...crates.map(crate => crate.ticks)) / 3600)}:00`;
    const count = strings[language]['story.contest']
      .replace('{taken}', crates.length).replace('{total}', crates.length).replace('{time}', longestTime);
    const complete = `${strings[language][line]}. ${count}`;
    ok(complete.length <= LINE_LIMIT, `${language}: "${complete}" is ${complete.length} characters, at most ${LINE_LIMIT}`);
  }
}

console.log('4) the line with the cargo percentage fits');
const stepsWithCargo = ACT_2_MISSIONS.flatMap(stepVariants).filter(step => step.cargo);
ok(stepsWithCargo.length > 0, `${stepsWithCargo.length} steps carry cargo`);
for (const language of ['en', 'it']) {
  for (const { line } of stepsWithCargo) {
    const complete = `${strings[language][line]}. ${strings[language]['story.cargo'].replace('{percent}', 100)}`;
    ok(complete.length <= LINE_LIMIT, `${language}: "${complete}" is ${complete.length} characters, at most ${LINE_LIMIT}`);
  }
}

console.log('5) the lines of the blockade fit');
const blockadeSteps = ACT_2_MISSIONS.flatMap(stepVariants).filter(step => step.type === 'blockade');
ok(blockadeSteps.length > 0, `${blockadeSteps.length} step is a blockade`);
for (const language of ['en', 'it']) {
  for (const { line, vehicles, ticks } of blockadeSteps) {
    const texts = strings[language];
    const longestTime = `${Math.floor(ticks / 3600)}:00`;
    const count = texts['story.blockade.cars'].replace('{count}', vehicles).replace('{total}', vehicles);
    const lines = [
      `${texts[line]}. ${count}`, texts['story.blockade.gap'],
      texts['story.blockade.hold'].replace('{time}', longestTime), texts['story.blockade.back'],
    ];
    lines.forEach(text => ok(text.length <= LINE_LIMIT, `${language}: "${text}" is ${text.length} characters, at most ${LINE_LIMIT}`));
  }
}

console.log('6) the optional missions');
const OPTIONAL_IDS = [23, 24];
const requiredDone = STORY_MISSIONS.filter(mission => mission.act <= 2 && !OPTIONAL_IDS.includes(mission.id)).map(mission => mission.id);
const progress = { done: requiredDone, choices: {} };
const stillOffered = availableStoryMissions(progress).map(mission => mission.id);
ok(isStoryActComplete(progress, 2), 'act 2 is complete without missions 23 and 24');
ok(stillOffered.join() === [...OPTIONAL_IDS, 26].join(), `23 and 24 stay available after that, next to 26 (${stillOffered})`);
ok(STORY_MISSIONS.every(mission => mission.after.every(id => !OPTIONAL_IDS.includes(id))), 'no mission waits for 23 or 24');

console.log('7) the lines of the search and of the wrecks fit');
const filled = (text, values) => Object.entries(values).reduce((result, [name, value]) => result.replace(`{${name}}`, value), text);
const searchSteps = ACT_2_MISSIONS.flatMap(stepVariants).filter(step => step.type === 'search');
const wreckSteps = ACT_2_MISSIONS.flatMap(stepVariants).filter(step => step.type === 'wreckCars');
ok(searchSteps.length > 0 && wreckSteps.length > 0, 'there are steps of both types');
for (const language of ['en', 'it']) {
  const texts = strings[language];
  const searchLines = searchSteps.flatMap(({ line, finds }) => {
    const count = filled(texts['story.search.count'], { count: finds.length, total: finds.length });
    return [`${texts[line]}. ${count}`, ...['cold', 'warm', 'hot'].map(hint => `${count}. ${texts[`story.search.${hint}`]}`)];
  });
  const wreckLines = wreckSteps.map(({ line, vehicles, seconds }) => {
    return `${texts[line]}. ${filled(texts['story.wreck'], { count: vehicles.length, total: vehicles.length })} · ${clockOf(seconds)}`;
  });
  [...searchLines, ...wreckLines].forEach(text => ok(text.length <= LINE_LIMIT, `${language}: "${text}" is ${text.length} characters, at most ${LINE_LIMIT}`));
  ok(texts['story.drivingSchool.offer'].length <= 105, `${language}: the offer of mission 24 is at most 105 characters`);
}

console.log('8) the line of the choice fits with the clock');
const chooseSteps = ACT_2_MISSIONS.flatMap(stepVariants).filter(step => step.type === 'choose');
ok(chooseSteps.length > 0, 'a step asks for a choice');
for (const language of ['en', 'it']) {
  const lines = chooseSteps.flatMap(({ line, seconds }) => [line, 'story.need.foot'].map(key => `${strings[language][key]} · ${clockOf(seconds)}`));
  lines.forEach(text => ok(text.length <= LINE_LIMIT, `${language}: "${text}" is ${text.length} characters, at most ${LINE_LIMIT}`));
}

console.log('9) the checks see names in every field');
const NESTED_STEP = {
  place: 'a', from: 'b', target: 'v1', crates: [{ place: 'c' }], finds: [{ place: 'd', vehicle: 'v2' }], options: [{ place: 'e' }], vehicles: ['v3'],
  guests: [{ pickup: 'l', stop: 'm' }], places: ['n'], car: 'v5',
  props: { people: [{ who: 'x', place: 'f' }], person: { who: 'y', place: 'g' }, vehicle: { vehicle: 'v4', place: 'h', otherPlaces: ['o'] }, fires: ['i'] },
  byChoice: { one: { place: 'j', text: 'story.one', who: 'z' } },
};
const nested = { key: 'nested', trigger: { place: 'k' }, steps: [NESTED_STEP] };
ok(placeKeysOf(nested).sort().join() === 'a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,v3', 'the places of every field are read');
ok(vehicleKeysOf(nested).sort().join() === 'v1,v2,v3,v4,v5', 'the vehicles of every field are read');
ok(['story.who.x', 'story.who.y', 'story.who.z', 'story.one'].every(key => textKeysOf(nested).includes(key)), 'the texts of people and choices are read');

finish();
