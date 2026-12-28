import { createChecker, createRuntimeSim } from './story-runtime-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run } = sim;

run(`
  var calls = [], failWith = null, lineA = null, lineB = null, endInStart = false;
  registerStoryStep('probeStep', {
    start: () => { calls.push('step'); if (endInStart) endStoryMission('abandoned'); },
    tick: step => { calls.push('stepTick'); return step.finish ? { done: true } : null; },
  });
  registerStoryModifier('probeA', {
    start: value => calls.push('start:' + value),
    tick: value => { calls.push('tick:' + value); return failWith; },
    leave: (value, mission, nextStep) => calls.push('leave:' + value + ':' + nextStep.label),
    line: () => lineA,
  });
  registerStoryModifier('probeB', { line: () => lineB });
`);

const step = fields => ({ type: 'probeStep', line: 'story.firstRing.line1', ...fields });
const calls = () => run('calls.join()');

function start(steps) {
  sim.reset();
  run('calls.length = 0; failWith = null; lineA = null; lineB = null; endInStart = false');
  return sim.startMission(steps);
}

console.log('1) the calls of the runtime');
start([step({ probeA: 'a', finish: true }), step({ label: 'second', finish: true }), step({ probeA: 'c' })]);
ok(calls() === 'step,start:a', `the modifier starts after the step (${calls()})`);
run('calls.length = 0; tickStory()');
ok(calls() === 'tick:a,stepTick,leave:a:second,step', `the modifier ticks before the step and leaves before the next one (${calls()})`);
run('calls.length = 0; tickStory()');
ok(calls() === 'stepTick,step,start:c', `a step without the field gets no call (${calls()})`);

console.log('2) a mission that ends while the step starts');
sim.reset();
run('calls.length = 0; endInStart = true');
sim.startMission([step({ probeA: 'a' })]);
ok(!run('isStoryActive()') && calls() === 'step', `no modifier starts (${calls()})`);
start([{ type: 'unknownStep', probeA: 'a', line: 'story.firstRing.line1' }]);
ok(!run('isStoryActive()') && calls() === '', 'no modifier starts for a step without a handler');
start([step({ probeA: null, finish: true }), step({ label: 'second' })]);
run('tickStory()');
ok(calls() === 'step,stepTick,step', `a field set to null gets no call (${calls()})`);
start([step({ probeA: 0 })]);
ok(calls() === 'step,start:0', `a field set to zero is on (${calls()})`);

console.log('3) a fail key');
start([step({ probeA: 'a' })]);
run("calls.length = 0; failWith = 'story.fail.lost'; tickStory()");
ok(!run('isStoryActive()') && run('storyEnds.at(-1).outcome') === 'failed', 'the mission is failed');
ok(run('storyEnds.at(-1).reasonKey') === 'story.fail.lost', 'with the reason of the modifier');
ok(calls() === 'tick:a', `the step does not tick any more (${calls()})`);

console.log('4) the line');
start([step({ probeA: 'a', probeB: 'b' })]);
const stepLine = run("t('story.firstRing.line1')");
ok(run('storyMissionLine()') === stepLine, 'without a text the line of the step shows');
run("lineB = 'from B'");
ok(run('storyMissionLine()') === 'from B', 'a modifier with a text replaces the line');
run("lineA = 'from A'");
ok(run('storyMissionLine()') === 'from A', 'the first text wins');

console.log('5) the next step is the resolved one');
const branches = { qiu: { label: 'qiuWay' }, ferro: { label: 'ferroWay' } };
for (const [choice, label] of [['qiu', 'qiuWay'], ['ferro', 'ferroWay']]) {
  start([step({ probeA: 'a', finish: true }), step({ byChoice: branches })]);
  run(`storyMission.choice = { key: 'ally', id: '${choice}' }; calls.length = 0; tickStory()`);
  ok(calls().includes(`leave:a:${label}`), `leave gets the step for the choice ${choice} (${calls()})`);
}

console.log('6) held stars between two steps');
const held = (place, fields) => ({ type: 'reach', place, line: 'story.firstRing.line1', ...fields });
const arrive = place => run(`putPlayerAtPlace('${place}'); tickStory()`);
const stars = () => run('wanted');
start([held('miloHouse', { holdStars: 2 }), held('sal', { holdStars: 2 }), held('dropOne'), held('dropTwo')]);
ok(stars() === 2, 'the step starts with the stars');
run('wantedChanges.length = 0');
arrive('miloHouse');
ok(run('storyMission.stepIndex') === 1 && stars() === 2 && run('wantedChanges.length') === 0, 'a next step that holds them keeps them');
arrive('sal');
ok(run('storyMission.stepIndex') === 2 && stars() === 0, 'a next step without them clears them');
start([{ type: 'escape', place: 'chinatown', holdStars: 2, line: 'story.firstRing.line1' }, held('miloHouse')]);
run('wanted = 0; wantedHeat = 0; crimeCd = 0; tickStory()');
ok(stars() === 2, 'on escape they come back while the step lasts');
arrive('chinatown');
ok(run('storyMission.stepIndex') === 1 && stars() === 0, 'and they are gone at its end');
start([held('miloHouse', { holdStars: 2 })]);
run("endStoryMission('failed', 'story.fail.time')");
ok(stars() === 0, 'the end of the mission clears them');

finish();
