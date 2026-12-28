import { createChecker } from './story-runtime-test-helpers.mjs';
import { createChoiceSim } from './story-choice-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createChoiceSim();
const { run, atChoice } = sim;
const step = () => run('storyMission.stepIndex');
const hold = count => run(`holdStory(${count})`);
const stepAfter = count => { hold(count); return step(); };

console.log('1) each option leads to its own place and text');
for (const [ally, escape, say] of [['qiu', 'escapeQiu', 'say4Qiu'], ['ferro', 'escapeFerro', 'say4Ferro']]) {
  const place = ally === 'qiu' ? 'restaurantQiu' : 'restaurantFerro';
  atChoice();
  ok(step() === 1 && run('storyMission.deadlineFrame - matchElapsedFrames') === 2400, `${ally}: the choice has 40 seconds`);
  run(`chooseAlly('${place}')`);
  ok(step() === 2 && run('storyMission.choice.id') === ally, `${ally}: chosen after 60 ticks`);
  ok(run('storyMission.step.place') === escape && run('storyMission.step.hunters') === 2, `${ally}: the escape goes to ${escape}`);
  run(`standBy('${escape}', 0)`);
  ok(stepAfter(1) === 3, `${ally}: the ally is brought to safety`);
  ok(run('storyMission.step.who') === ally && run('storyMission.step.text') === `story.tableForThree.${say}`, `${ally}: the ally speaks`);
  hold(200);
  ok(run('storyEnds.at(-1).outcome') === 'passed', `${ally}: the mission is passed`);
}

console.log('2) 59 ticks do not choose and leaving restarts the count');
{
  atChoice();
  run("standBy('restaurantTable', 0)"); hold(1);
  run("standBy('restaurantFerro')");
  ok(stepAfter(59) === 1, '59 ticks next to Ferro choose nothing');
  run("standBy('restaurantTable', 0)"); hold(1);
  run("standBy('restaurantFerro')");
  ok(stepAfter(59) === 1, 'the count starts again after leaving');
  ok(stepAfter(1) === 2 && run('storyMission.choice.id') === 'ferro', 'the 60th tick in a row chooses');
}

console.log('3) the option next to the player at the start needs 300 ticks');
{
  atChoice();
  ok(stepAfter(299) === 1, '299 ticks next to Qiu choose nothing');
  ok(stepAfter(1) === 2 && run('storyMission.choice.id') === 'qiu', 'the 300th tick chooses Qiu');
  atChoice();
  hold(100);
  run("standBy('restaurantTable', 0)"); hold(1);
  run("standBy('restaurantQiu')");
  ok(stepAfter(59) === 1 && stepAfter(1) === 2, 'after leaving and coming back 60 ticks are enough');
}

console.log('4) a car next to a person does not choose');
{
  atChoice();
  run("standBy('restaurantTable', 0)"); hold(1);
  run("var seat = placeTestCar('restaurantFerro'); seatTestPlayerIn(seat)");
  run('for (let n = 0; n < 400; n++) { seat.x = STORY_PLACES.restaurantFerro.x; seat.y = STORY_PLACES.restaurantFerro.y; seat.speed = 0; holdStory(1); }');
  ok(step() === 1 && run('storyMission.choice') === null, 'the player in the car chooses nobody');
  ok(run("storyMissionLine() === t('story.need.foot')"), 'the line asks to get out');
  run("player.car = null; seat.driver = null; seat.role = 'parked'; standBy('restaurantTable', 0)"); hold(1);
  ok(run("storyMissionLine() === t('story.tableForThree.line2')"), 'away from the car the line is back');
}

console.log('5) the same three gunmen before and after the choice');
{
  atChoice();
  run('var posted = tableGunmen()');
  ok(run('posted.length') === 3 && run('posted.every(gunman => storyMission.actors.people.includes(gunman))'), 'three gunmen are posted');
  run('posted[0].dead = true'); hold(30);
  ok(run('tableGunmen().filter(gunman => !posted.includes(gunman)).length') === 0, 'a killed gunman is not replaced');
  run("chooseAlly('restaurantFerro')"); hold(30);
  ok(run('posted.every(gunman => storyMission.actors.people.includes(gunman) && !!gunman.storyHome)'), 'they stay posted after the choice');
  ok(run('tableGunmen().filter(gunman => !posted.includes(gunman)).length') === 0, 'no fourth gunman shows up');
  run("endStoryMission('failed', 'story.fail.down')");
  ok(run('posted.every(gunman => !peds.includes(gunman))'), 'none is left after the mission');
}

console.log('6) gunmen with no free spot are retried and never block the choice');
{
  run('var realSpawnGunmen = spawnStoryGunmen; var gunmenPerTry = 1');
  run('spawnStoryGunmen = (count, x, y, posted) => realSpawnGunmen(Math.min(count, gunmenPerTry), x, y, posted)');
  atChoice();
  ok(run('tableGunmen().length') === 1, 'one gunman at the start');
  hold(10);
  ok(run('tableGunmen().length') === 3, 'the missing two come later and never more');
  ok(run('new Set(tableGunmen().map(gunman => gunman.storyHome.x + ":" + gunman.storyHome.y)).size') === 3, 'each on its own spot');
  run('gunmenPerTry = 0');
  atChoice();
  run("chooseAlly('restaurantQiu')");
  ok(step() === 2, 'the choice works with no gunman at all');
  run('spawnStoryGunmen = realSpawnGunmen');
}

console.log('7) the chosen one leaves with the player, the other runs away');
{
  atChoice();
  run("var qiu = personNamed('qiu'), ferro = personNamed('ferro'); chooseAlly('restaurantQiu')");
  ok(run('!peds.includes(qiu) && !storyMission.actors.people.includes(qiu)'), 'Qiu is gone from the street');
  ok(run("peds.includes(ferro) && ferro.role === 'civ' && ferro.panic > 0 && !ferro.storyOwned"), 'Ferro is a civilian in panic');
  ok(run('!storyMission.actors.people.includes(ferro) && storyMission.stepState.propPeople.length === 0'), 'Ferro is no longer an actor');
}

console.log('8) a downed or killed person blocks nothing');
{
  atChoice();
  run("personNamed('ferro').ko = true; chooseAlly('restaurantFerro')");
  ok(step() === 2 && run('storyMission.choice.id') === 'ferro', 'a downed person can still be chosen');
  atChoice();
  run("var fallen = personNamed('ferro'); fallen.dead = true; chooseAlly('restaurantQiu')");
  ok(step() === 2, 'the choice works with the other one killed');
  ok(run('!fallen.panic && !fallen.storyOwned && !storyMission.actors.people.includes(fallen)'), 'the killed one is released without panic');
}

console.log('9) after 40 seconds the mission fails');
{
  atChoice();
  run("standBy('restaurantTable', 0)");
  hold(2399);
  ok(step() === 1, 'still on just before the limit');
  hold(1);
  ok(run("storyEnds.at(-1).outcome === 'failed' && storyEnds.at(-1).reasonKey === 'story.fail.time'"), 'failed for the time');
  ok(run('tableGunmen().length') === 0, 'the gunmen leave with the mission');
}

finish();
