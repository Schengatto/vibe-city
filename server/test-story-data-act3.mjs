import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createChecker } from './story-runtime-test-helpers.mjs';
import { createStorySim } from './story-test-kit.mjs';
import { missingFrom, placeKeysOf, stepVariants, textKeysOf, vehicleKeysOf } from './story-data-names.mjs';

const require = createRequire(import.meta.url);
const { STORY_MISSIONS } = require('../js/story/story-missions.js');
const { STORY_PLACES, STORY_VEHICLES } = require('../js/story/story-places.js');
const { availableStoryMissions } = require('../js/story/story-progress.js');
const strings = new Function('localStorage', 'navigator', 'document',
  fs.readFileSync(new URL('../js/core/i18n.js', import.meta.url), 'utf8') + '\n;return STR;')(
  { getItem: () => null, setItem() {} }, { language: 'en' }, undefined);

const { ok, finish } = createChecker();
const { run } = createStorySim();
const PLANNED = {
  26: { after: [25], reward: 300 },
  27: { after: [26], reward: 350 },
  28: { after: [27], reward: 400 },
  29: { after: [27], reward: 450 },
  30: { after: [28], reward: 450 },
  31: { after: [29, 30], reward: 500 },
  32: { after: [26], reward: 350 },
  33: { after: [32], reward: 400 },
  34: { after: [33], reward: 500 },
  35: { after: [34], reward: 450 },
  36: { after: [31], reward: 500 },
  37: { after: [36], reward: 500 },
  38: { after: [36], reward: 400 },
  39: { after: [35, 37], reward: 700 },
};
const HOLD_STARS_TYPES = ['reach', 'escape'];
const PICKUP_CLEARANCE = 150;
const FIRST_ID = 26;
const NEVER_REQUIRED_ID = 38;
const CLOCK_SUFFIX = ' \u00b7 0:00';
const ACT_3_MISSIONS = STORY_MISSIONS.filter(mission => mission.act === 3);
const roadblockKeysOf = mission => stepVariants(mission).flatMap(step => step.roadblocks || []);

console.log('1) ids, order and rewards');
ok(ACT_3_MISSIONS.length > 0, `act 3 has ${ACT_3_MISSIONS.length} missions`);
ok(ACT_3_MISSIONS.every((mission, index) => mission.id === FIRST_ID + index), 'the ids run from 26 without holes');
for (const { id, after, reward } of ACT_3_MISSIONS) {
  ok(after.join() === PLANNED[id]?.after.join(), `mission ${id}: it waits for ${after}`);
  ok(reward === PLANNED[id]?.reward, `mission ${id}: the reward is ${reward}`);
}
ok(STORY_MISSIONS.every(mission => !mission.after.includes(NEVER_REQUIRED_ID)), 'no mission waits for 38');
const isOfferedWith = (id, done) => availableStoryMissions({ done, choices: {} }, STORY_MISSIONS).some(mission => mission.id === id);
ok(isOfferedWith(39, [35, 37]), 'mission 39 opens with 35 and 37');
ok(!isOfferedWith(39, [35]) && !isOfferedWith(39, [37]), 'and not with only one of them');

console.log('2) every name in the data exists');
const misspelledBurn = { trigger: {}, steps: [{ type: 'burnCar', car: 'evidenceVam' }] };
ok(missingFrom(vehicleKeysOf(misspelledBurn), STORY_VEHICLES).join() === 'evidenceVam', 'a wrong vehicle name in the field car is found');
const misspelledSpare = { trigger: { place: 'veraElection' }, steps: [{ type: 'reach', props: { vehicle: { place: 'electionCar', otherPlaces: ['electionCarSpar'] } } }] };
ok(missingFrom(placeKeysOf(misspelledSpare), STORY_PLACES).join() === 'electionCarSpar', 'a wrong place name in otherPlaces is found');
for (const mission of ACT_3_MISSIONS) {
  const missingPlaces = missingFrom(placeKeysOf(mission), STORY_PLACES);
  const missingVehicles = missingFrom(vehicleKeysOf(mission), STORY_VEHICLES);
  ok(!missingPlaces.length, `mission ${mission.id}: every place exists ${missingPlaces}`);
  ok(!missingVehicles.length, `mission ${mission.id}: every vehicle exists ${missingVehicles}`);
  ok(stepVariants(mission).every(step => !('slack' in step) || step.slack >= 1.25), `mission ${mission.id}: slack is at least 1.25`);
  for (const language of ['en', 'it']) {
    const missingTexts = missingFrom(textKeysOf(mission), strings[language]);
    ok(!missingTexts.length, `mission ${mission.id}: every ${language} text exists ${missingTexts}`);
  }
}

console.log('3) roadblocks');
const usedRoadblocks = [...new Set(ACT_3_MISSIONS.flatMap(roadblockKeysOf))];
ok(usedRoadblocks.every(key => run(`'${key}' in STORY_ROADBLOCKS`)), `every roadblock of a step exists (${usedRoadblocks.length} used)`);
for (const key of run('Object.keys(STORY_ROADBLOCKS).join()').split(',')) {
  const crosses = run(`(() => {
    const { edgeIndex, spots } = STORY_ROADBLOCKS['${key}'], edge = edges[edgeIndex];
    const ends = [nodes[edge.a], nodes[edge.b]];
    return spots.every(spot => spot.x > Math.min(...ends.map(end => end.x)) && spot.x < Math.max(...ends.map(end => end.x))
      && ends.every(end => Math.abs(end.y - spot.y) < 150));
  })()`);
  ok(crosses, `${key}: its edge crosses the line of its cars`);
}

console.log('4) the texts fit');
const fits = (text, limit) => ok(text.length <= limit, `"${text}" is ${text.length} characters, at most ${limit}`);
const delivered = (texts, { guests }) => (guests
  ? `. ${texts['story.line.passengers'].replace('{done}', guests.length).replace('{total}', guests.length)}`
  : '');
const lineAsShown = (texts, step) => {
  const { line, hits, slack, seconds } = step;
  const count = hits?.allowed ? `. ${texts['story.hits'].replace('{count}', hits.allowed).replace('{allowed}', hits.allowed)}` : '';
  return `${texts[line]}${delivered(texts, step)}${count}${slack || seconds ? CLOCK_SUFFIX : ''}`;
};
for (const language of ['en', 'it']) {
  const texts = strings[language];
  for (const mission of ACT_3_MISSIONS) {
    fits(texts[`story.${mission.key}.title`], 48);
    fits(texts[`story.${mission.key}.offer`], mission.trigger.type === 'car' ? 105 : 160);
    for (const step of stepVariants(mission)) {
      if (step.line) fits(lineAsShown(texts, step), 48);
      if (step.text) fits(texts[step.text], 160);
    }
  }
}

const filled = (text, values) => Object.entries(values).reduce((result, [name, value]) => result.replace(`{${name}}`, value), text);
for (const language of ['en', 'it']) {
  const texts = strings[language];
  for (const { places, clock } of ACT_3_MISSIONS.flatMap(stepVariants).filter(step => step.type === 'rob')) {
    fits(filled(texts['story.line.rob'], { done: places.length, total: places.length, seconds: clock }), 48);
  }
  for (const { speedBomb } of ACT_3_MISSIONS.flatMap(stepVariants).filter(step => step.speedBomb)) {
    fits(filled(texts['story.line.bombSlow'], { seconds: Math.ceil(speedBomb.grace / 60) }), 48);
    fits(texts['story.line.bombArmed'], 48);
  }
}

console.log('5) held stars');
const holding = STORY_MISSIONS.flatMap(stepVariants).filter(step => step.holdStars);
ok(holding.length >= 2 && holding.every(step => HOLD_STARS_TYPES.includes(step.type)), `only on reach and escape (${holding.map(step => step.type)})`);
ok(holding.every(step => !step.notWanted && !step.failWanted), 'never next to a step that wants no stars');

console.log('6) a chase');
const chased = STORY_MISSIONS.flatMap(stepVariants).filter(step => step.chased);
ok(chased.length > 0 && chased.every(step => [1, 2].includes(step.chased.cars)), `one or two cars (${chased.map(step => step.chased.cars)})`);
ok(chased.every(step => step.type === 'reach'), 'only on reach');

console.log('7) a pickup is never ambiguous');
const distanceBetween = (first, second) => Math.hypot(STORY_PLACES[first].x - STORY_PLACES[second].x, STORY_PLACES[first].y - STORY_PLACES[second].y);
for (const mission of ACT_3_MISSIONS) {
  for (const { guests } of stepVariants(mission).filter(step => step.guests)) {
    const others = [...guests.map(guest => guest.stop), mission.trigger.place];
    const nearest = Math.min(...guests.flatMap(guest => others.map(other => distanceBetween(guest.pickup, other))));
    ok(nearest >= PICKUP_CLEARANCE, `mission ${mission.id}: no pickup near a stop or the lobby (${Math.round(nearest)} px)`);
  }
}

finish();
