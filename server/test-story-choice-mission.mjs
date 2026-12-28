import { createChecker, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createChoiceSim } from './story-choice-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createChoiceSim();
const { run, atChoice } = sim;
const SAVE_KEY = 'vibeCity.save';
const clean = raw => run(`JSON.stringify(cleanStoryProgress(${JSON.stringify(raw)}))`);

console.log('1) a choice is saved only when the mission is passed');
for (const [label, ending] of [['failed', "endStoryMission('failed', 'story.fail.down')"], ['quit', 'quitStory()']]) {
  atChoice();
  run("chooseAlly('restaurantQiu')");
  ok(run('storyMission.choice.id') === 'qiu', `${label}: Qiu is chosen before the end`);
  run(`${ending}; saveGame()`);
  ok(run('JSON.stringify(storyProgress.choices)') === '{}', `${label}: no choice in the progress`);
  ok(!sim.storage.get(SAVE_KEY).includes('ally'), `${label}: no choice in the save`);
  run('startDinner()');
  ok(run('storyMission.choice') === null, `${label}: the next try starts with no choice`);
  run("holdUntilStep(1); chooseAlly('restaurantFerro')");
  ok(run('storyMission.choice.id') === 'ferro', `${label}: the other option is open`);
}

console.log('2) the choice of a passed mission is there after a reload');
{
  atChoice();
  run("chooseAlly('restaurantFerro'); standBy('escapeFerro', 0); holdStory(300)");
  ok(run("storyEnds.at(-1).outcome === 'passed' && storyEnds.at(-1).actComplete === true"), 'passed and the act is complete');
  const save = sim.storage.get(SAVE_KEY);
  const reloaded = createChoiceSim();
  reloaded.run(`applySave(${save})`);
  ok(reloaded.run('storyProgress.choices.ally') === 'ferro' && reloaded.run("storyChoice('ally')") === 'ferro', 'Ferro is still the ally');
}

console.log('3) unknown values are dropped, unknown keys are kept');
ok(clean({ choices: { ally: 'x', foo: 1 } }) === '{"done":[],"choices":{"foo":1}}', 'a wrong ally goes, foo stays');
ok(clean({ choices: { ally: 'ferro' } }) === '{"done":[],"choices":{"ally":"ferro"}}', 'a right ally stays');
ok(run("JSON.stringify(markStoryDone({ done: [], choices: {} }, 1, null).choices)") === '{}', 'no choice passed, none written');
ok(run("markStoryDone({ done: [], choices: {} }, 25, { key: 'ally', id: 'qiu' }).choices.ally") === 'qiu', 'a passed choice is written');

console.log('4) storyChoice falls back');
{
  run('storyProgress = cleanStoryProgress({ done: [] })');
  ok(run("storyChoice('ally')") === null, 'nothing stored and mission 25 open gives null');
  run('storyProgress = cleanStoryProgress({ done: [25] })');
  ok(run("storyChoice('ally')") === 'qiu', 'mission 25 done with nothing stored gives the first option');
  run("storyProgress.choices.ally = 'ferro'");
  ok(run("storyChoice('ally')") === 'ferro', 'the stored value wins');
  run("STORY_MISSIONS.push({ id: 56, act: 5, after: [], steps: [{ type: 'choose', key: 'end', options: [{ id: 'leave' }, { id: 'stay' }] }] })");
  ok(run("storyChoice('end')") === null, 'a second key is null while its mission is open');
  run('storyProgress.done.push(56)');
  ok(run("storyChoice('end')") === 'leave' && run("storyChoice('nothing')") === null, 'and its first option once done');
  run('STORY_MISSIONS.pop()');
}

console.log('5) byChoice with no choice made');
for (const [label, done, choices, expected] of [['nothing stored', [], {}, 'qiu'], ['Ferro stored', [25], { ally: 'ferro' }, 'ferro']]) {
  sim.reset();
  run(`storyProgress = cleanStoryProgress(${JSON.stringify({ done, choices })})`);
  sim.startMission([{ type: 'say', line: 'story.tableForThree.line4', byChoice: { qiu: { who: 'qiu', text: 'story.tableForThree.say4Qiu' }, ferro: { who: 'ferro', text: 'story.tableForThree.say4Ferro' } } }]);
  ok(run('storyMission.step.who') === expected, `${label}: ${expected} speaks`);
}

console.log('6) Qiu and Ferro stay through the say and leave with the mission');
{
  sim.reset();
  run('startDinner()');
  run("var dinner = [personNamed('qiu'), personNamed('ferro')]");
  run('holdUntilStep(1)');
  ok(run("dinner.every(person => peds.includes(person) && storyMission.stepState.propPeople.includes(person))"), 'the same two people are at the choice');
  ok(run("peds.filter(person => person.who === 'qiu' || person.who === 'ferro').length") === 2, 'nobody is doubled');
  run("endStoryMission('failed', 'story.fail.down')");
  ok(run("dinner.every(person => person.role === 'civ' && !person.storyOwned)") && run('liveStoryEntities().length') === 0, 'both are passers-by after the mission');
}

console.log('7) kept people are handed on with the new ones over several steps');
{
  sim.reset();
  const say = who => ({ ...SAY_IRIS, props: { people: [{ who, place: who === 'qiu' ? 'restaurantQiu' : 'restaurantFerro' }] }, keepProps: true });
  sim.startMission([say('qiu'), say('ferro'), SAY_IRIS, SAY_IRIS]);
  run('holdUntilStep(2)');
  ok(run('storyMission.stepState.propPeople.map(person => person.who).join()') === 'qiu,ferro', 'both reach the third step');
  run('var kept = [...storyMission.stepState.propPeople]; holdUntilStep(3)');
  ok(run('kept.every(person => !peds.includes(person) && !storyMission.actors.people.includes(person))'), 'a step that does not keep them removes them');
}

console.log('8) a car on the spot of Ferro holds the mission with a message');
{
  sim.reset();
  run("cameraActive = false; readyForDinner(); var blocker = placeTestCar('restaurantFerro'); startStoryMission(STORY_MISSIONS.find(mission => mission.id === 25))");
  ok(run("storyMissionLine() === t('story.tableForThree.line1')"), 'the speech goes first');
  run('holdStory(300)');
  ok(run('storyMission.stepIndex') === 0 && run("storyMissionLine() === t('story.need.clearSpot')"), 'then the line asks to clear the spot');
  run('cars.splice(cars.indexOf(blocker), 1); holdStory(1)');
  ok(run('storyMission.stepIndex') === 1 && !!run("personNamed('ferro')"), 'Ferro arrives and the choice starts');
}

console.log('9) an Act 1 save loads unchanged');
{
  const act1 = createChoiceSim();
  const story = { done: [1, 2, 3, 4, 5, 6, 7, 8, 9], choices: {} };
  act1.run(`applySave({ v: SAVE_VERSION, story: ${JSON.stringify(story)} })`);
  ok(act1.run('JSON.stringify(storyProgress)') === JSON.stringify(story), 'the progress is as saved');
  ok(act1.run('availableStoryMissions(storyProgress).map(mission => mission.id).join()') === '10,16,22', '10, 16 and 22 are offered');
}

console.log('10) an optional mission does not repeat Act complete');
for (const id of [23, 24]) {
  sim.reset();
  run(`storyProgress = cleanStoryProgress({ done: [...Array(22).keys()].map(index => index + 1).concat(25) }); storyEnds.length = 0`);
  run(`startStoryMission({ ...STORY_MISSIONS.find(mission => mission.id === ${id}), trigger: { type: 'phone' } }); endStoryMission('passed')`);
  ok(run(`storyProgress.done.includes(${id}) && storyEnds.at(-1).actComplete === false`), `mission ${id}: passed with no act message`);
}

finish();
