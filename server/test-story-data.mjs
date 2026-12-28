import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const jsRoot = path.resolve(here, '..', 'js');
const context = vm.createContext({});
const STORY_DATA_FILES = ['places-act3', 'places-act2', 'places', 'missions-act3', 'missions-act2', 'missions', 'progress'];
for (const file of STORY_DATA_FILES.map(name => `story-${name}.js`)) {
  vm.runInContext(fs.readFileSync(path.join(jsRoot, 'story', file), 'utf8'), context, { filename: file });
}
const story = vm.runInContext(`({
  STORY_PLACES, STORY_VEHICLES, storyPlace, STORY_TOTAL, STORY_MISSIONS, emptyStoryProgress,
  cleanStoryProgress, availableStoryMissions, markStoryDone, isStoryActComplete
})`, context);
const strings = new Function('localStorage', 'navigator', 'document',
  fs.readFileSync(path.join(jsRoot, 'core', 'i18n.js'), 'utf8') + '\n;return STR;')(
  { getItem: () => null, setItem() {} }, { language: 'en' }, undefined);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const plain = value => JSON.parse(JSON.stringify(value));
const same = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
const idsOf = missions => plain(missions.map(mission => mission.id));
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
const progressWith = done => ({ done, choices: {} });
const missions = plain(story.STORY_MISSIONS);
const steps = missions.flatMap(mission => mission.steps.map(step => ({ mission, step })));

const STEP_TYPES = ['say', 'reach', 'board', 'loseCops', 'tail', 'extinguish', 'stopCar', 'respray', 'escape', 'defend', 'contest', 'blockade', 'search', 'wreckCars', 'choose', 'passengers'];
const variantsOf = step => [step, ...Object.values(step.byChoice || {})];
const capitalized = word => word.charAt(0).toUpperCase() + word.slice(1);
const sayVariantsOf = step => (step.byChoice
  ? Object.entries(step.byChoice).map(([option, fields]) => ({ ...step, ...fields, suffix: capitalized(option) }))
  : [{ ...step, suffix: '' }]);
const sayVariantsIn = mission => mission.steps.filter(step => step.type === 'say').flatMap(sayVariantsOf);

function placeKeysOf(mission) {
  const keys = [mission.trigger.place];
  for (const step of mission.steps.flatMap(variantsOf)) {
    for (const key of [step.place, step.from]) if (key) keys.push(key);
    keys.push(...(step.places || []), ...(step.guests || []).flatMap(guest => [guest.pickup, guest.stop]));
    keys.push(...(step.props?.vehicle?.otherPlaces || []));
    keys.push(...[...(step.options || []), ...(step.props?.people || [])].map(spot => spot.place));
    if (step.props?.person) keys.push(step.props.person.place);
    if (step.props?.vehicle) keys.push(step.props.vehicle.place);
    if (step.props?.fires) keys.push(...step.props.fires);
  }
  return keys;
}

function vehicleKeysOf(mission) {
  const keys = [];
  if (mission.trigger.vehicle) keys.push(mission.trigger.vehicle);
  for (const step of mission.steps) {
    for (const key of [step.vehicle, step.target, step.car]) if (key) keys.push(key);
    if (step.props?.vehicle) keys.push(step.props.vehicle.vehicle);
  }
  return keys;
}

function missionTextKeys(mission) {
  const keys = [`story.${mission.key}.title`, `story.${mission.key}.offer`];
  for (const step of mission.steps) keys.push(step.line);
  for (const step of mission.steps) if (step.hitLine) keys.push(step.hitLine);
  keys.push(...sayVariantsIn(mission).map(say => say.text));
  return keys;
}

function speakerKeysOf(mission) {
  const speakers = sayVariantsIn(mission).map(say => say.who);
  speakers.push(...mission.steps.flatMap(step => step.props?.people || []).map(person => person.who));
  if (mission.trigger.who) speakers.push(mission.trigger.who);
  return speakers.map(who => `story.who.${who}`);
}

console.log('1) data shape');
ok(story.STORY_TOTAL === 56, 'the story has 56 missions in total');
ok(idsOf(story.STORY_MISSIONS.filter(mission => mission.act === 1)).join() === range(1, 9).join(), 'Act 1 holds missions 1 to 9 in order');
ok(new Set(missions.map(mission => mission.id)).size === missions.length, 'mission ids are unique');
ok(new Set(missions.map(mission => mission.key)).size === missions.length, 'mission keys are unique');
const ACT_LAST_IDS = [9, 25, 39];
const actOf = id => ACT_LAST_IDS.findIndex(lastId => id <= lastId) + 1;
ok(missions.every(mission => mission.act === actOf(mission.id)), 'missions 1 to 9 are act 1, 10 to 25 act 2, 26 to 39 act 3');
ok(missions.every(mission => mission.after.every(id => missions.some(other => other.id === id))), 'every after id exists');
ok(missions.every(mission => ['phone', 'person', 'car'].includes(mission.trigger.type)), 'trigger types are phone, person or car');
ok(steps.every(({ step }) => STEP_TYPES.includes(step.type)), 'every step type is a known one');
ok(missions.every(mission => placeKeysOf(mission).every(key => key in story.STORY_PLACES)), 'every place exists');
ok(missions.every(mission => vehicleKeysOf(mission).every(key => key in story.STORY_VEHICLES)), 'every vehicle exists');
ok(missions.every(mission => mission.steps.every((step, index) => step.line === `story.${mission.key}.line${index + 1}`)), 'line keys follow the 1-based step position');
ok(missions.every(mission => mission.steps.every((step, index) => step.type !== 'say'
  || sayVariantsOf(step).every(say => say.text === `story.${mission.key}.say${index + 1}${say.suffix}`))), 'say keys follow the 1-based step position');
ok(missions.flatMap(sayVariantsIn).every(step => typeof step.who === 'string' && typeof step.text === 'string'), 'every say has who and text');
ok(steps.filter(({ step }) => 'slack' in step).every(({ step }) => step.slack >= 1.25), 'slack is at least 1.25 everywhere');
ok(missions[0].steps.filter(step => 'slack' in step).every(step => step.slack >= 1.5), 'slack is at least 1.5 in mission 1');

console.log('2) places');
ok(same(story.STORY_PLACES.spawnPhone, { x: (196 + 0.5) * 32, y: (106 + 0.5) * 32 }), 'a tile place becomes the pixel centre of its tile');
ok(same(story.STORY_PLACES.taxiStand, { x: 7243, y: 4755, angle: 1.57 }), 'a vehicle spot keeps its measured pixels and angle');
ok(story.storyPlace('sal') === story.STORY_PLACES.sal, 'storyPlace returns the place');
let thrown = false;
try { story.storyPlace('nowhere'); } catch (error) { thrown = true; }
ok(thrown, 'storyPlace throws on an unknown key');
ok(same(story.STORY_VEHICLES.armoredVan, { make: 'bank' }), 'the armoured van uses the bank make');

console.log('3) availableStoryMissions');
const available = done => idsOf(story.availableStoryMissions(progressWith(done)));
ok(same(available([]), [1]), 'nothing done gives mission 1');
ok(same(available([1]), [2, 3]), '1 done gives 2 and 3');
ok(same(available([1, 2]), [3, 4]), '1 and 2 done give 3 and 4');
ok(same(available(range(1, 6)), [7]), '1 to 6 done give 7');
ok(same(available(range(1, 7)), [8]), '1 to 7 done give 8');
ok(same(available(range(1, 9)), [10, 16, 22]), '1 to 9 done give 10, 16 and 22');
ok(same(idsOf(story.availableStoryMissions(progressWith([]), [missions[1]])), []), 'a custom mission list is honoured');

console.log('4) cleanStoryProgress and markStoryDone');
const empty = { done: [], choices: {} };
ok(same(story.emptyStoryProgress(), empty), 'the empty value has no missions and no choices');
for (const [label, raw] of [['undefined', undefined], ['null', null], ['a string', 'x'], ['an array', []], ['a bad done', { done: 'x' }]]) {
  ok(same(story.cleanStoryProgress(raw), empty), `${label} gives the empty value`);
}
ok(same(story.cleanStoryProgress({ done: [2, 2, 1, 99, -1, 1.5, '3'], choices: [] }), { done: [1, 2], choices: {} }), 'done keeps unique integers 1-56 sorted and choices must be an object');
ok(same(story.cleanStoryProgress({ done: [3], choices: { act2: 'milo' } }), { done: [3], choices: { act2: 'milo' } }), 'a plain choices object is kept');
const before = progressWith([1]);
const after = story.markStoryDone(before, 2);
ok(same(after, { done: [1, 2], choices: {} }) && after !== before && same(before, progressWith([1])), 'markStoryDone returns a new object and leaves the old one');
ok(same(story.markStoryDone(after, 2).done, [1, 2]), 'markStoryDone adds no duplicates');

const standalone = createRequire(import.meta.url)(path.join(jsRoot, 'story', 'story-progress.js'));
ok(same(idsOf(standalone.availableStoryMissions(standalone.emptyStoryProgress())), [1]), 'require of story-progress.js alone finds the first mission');
ok(same(standalone.cleanStoryProgress({ done: [2, 99] }), { done: [2], choices: {} }), 'require of story-progress.js alone cleans progress');

console.log('5) isStoryActComplete');
ok(!story.isStoryActComplete(progressWith(range(1, 8)), 1), 'act 1 is not complete with 1 to 8');
ok(story.isStoryActComplete(progressWith(range(1, 9)), 1), 'act 1 is complete with 1 to 9');
ok(!story.isStoryActComplete(progressWith(range(1, 9)), 2), 'act 2 is not complete with 1 to 9');
const withOptional = [{ id: 1, act: 1 }, { id: 2, act: 1, optional: true }];
ok(story.isStoryActComplete(progressWith([1]), 1, withOptional), 'optional missions are not required');

console.log('6) texts');
const storyKeys = language => Object.keys(strings[language]).filter(key => key.startsWith('story.')).sort();
ok(storyKeys('en').length > 0 && same(storyKeys('en'), storyKeys('it')), 'en and it hold the same story keys');
const runtimeKeys = ['fail.down', 'fail.vehicle', 'fail.damage', 'fail.time', 'fail.lost', 'fail.spotted', 'fail.touched', 'fail.hits', 'fail.defend', 'fail.rivals', 'fail.cargo', 'fail.wanted', 'fail.met', 'line.passengers', 'line.apart', 'blockade.cars', 'blockade.gap', 'blockade.hold', 'blockade.back', 'cargo', 'hits', 'defend', 'contest', 'search.count', 'search.cold', 'search.warm', 'search.hot', 'wreck', 'need.anyCar', 'need.vehicle', 'need.foot', 'need.calm', 'need.stop', 'need.clearSpot', 'busy', 'wantedFirst', 'fail.abandoned', 'abandon.ask', 'abandon.yes', 'card.passed', 'card.failed', 'card.reward', 'card.progress', 'card.act'].map(key => 'story.' + key);
const required = [...new Set(missions.flatMap(mission => [...missionTextKeys(mission), ...speakerKeysOf(mission)]))];
for (const language of ['en', 'it']) {
  ok(required.every(key => typeof strings[language][key] === 'string' && strings[language][key].length > 0), `${language}: every story text key exists`);
  ok(runtimeKeys.every(key => strings[language][key]), `${language}: every runtime story text exists`);
  ok(storyKeys(language).every(key => required.includes(key) || runtimeKeys.includes(key)), `${language}: no story key is unused`);
  const limit = key => (key.includes('.line') ? 48 : key.includes('.offer') || key.includes('.say') ? 160 : 0);
  const tooLong = storyKeys(language).filter(key => limit(key) && strings[language][key].length > limit(key));
  ok(!tooLong.length, `${language}: offer and say at most 160, line at most 48${tooLong.length ? ' (' + tooLong.join(', ') + ')' : ''}`);
}
ok(storyKeys('it').every(key => !/turno|turni/i.test(strings.it[key])), 'no turno or turni in the Italian story texts');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
