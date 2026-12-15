import vm from 'node:vm';
import { makeChecker, source, plain } from './career-goals-kit.mjs';

const { ok, finish } = makeChecker();
const TODAY = '2026-12-05';

function makeNode() {
  const classes = new Set(['hidden']);
  return {
    textContent: '', onclick: null,
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
    },
  };
}

function buildSandbox(overrides = {}) {
  const nodes = { '#runResultNext': makeNode(), '#runResultNextText': makeNode(), '#runResultNextPlay': makeNode() };
  const launches = [];
  const context = vm.createContext({
    Math, Map, Date, Number, Array, JSON, Object, launches,
    $: selector => nodes[selector],
    t: (key, params) => key + (params ? JSON.stringify(params) : ''),
    goalProgress: (goal, record) => record[goal.id] || 0,
    currentGoals: () => ({ goals: [{ id: 'jobs3', target: 3 }, { id: 'tips2', target: 2 }], state: { done: [false, false] } }),
    loadCareerRecord: () => ({ jobs3: 1, tips2: 0 }),
    loadCareerStreak: () => ({ current: 0, lastDay: null }),
    careerDayId: () => TODAY,
    careerResetCountdown: () => ({ hours: 5, minutes: 7 }),
    localChallenges: () => ({ daily: { id: 'daily:2026-12-05', kind: 'daily' } }),
    challengeLocalBest: () => null,
    challengeRunConfig: (def, practice) => ({ challengeId: def.id, practice }),
    launchRun: config => launches.push(config),
    runConfig: null,
    spExtraModesOn: () => true,
    ...overrides,
  });
  for (const file of ['ui/what-next-model.js', 'ui/what-next.js']) vm.runInContext(source(file), context, { filename: file });
  return { context, nodes, launches };
}

const row = (id, progress, target, done = false) => ({ id, progress, target, done });
const baseInput = {
  before: [row('jobs3', 1, 3), row('tips2', 0, 2)],
  after: [row('jobs3', 1, 3), row('tips2', 0, 2)],
  streak: { current: 0, lastDay: null },
  todayId: TODAY,
  dailyPlayed: true,
  countdown: { hours: 5, minutes: 7 },
};
const pick = (overrides = {}) => {
  const { context } = buildSandbox();
  context.input = { ...baseInput, ...overrides };
  return plain(vm.runInContext('whatNextLine(input)', context));
};

console.log('1) whatNextLine branches');
{
  const moved = pick({ after: [row('jobs3', 2, 3), row('tips2', 0, 2)] });
  ok(moved.key === 'next.goal' && moved.params.n === 1 && moved.params.goalId === 'jobs3' && !moved.playDaily, 'a moved open goal names the remaining count and the goal');
  const streak = pick({ streak: { current: 4, lastDay: TODAY } });
  ok(streak.key === 'next.streak' && streak.params.n === 4 && !streak.playDaily, 'a streak settled today is reported');
  const daily = pick({ dailyPlayed: false });
  ok(daily.key === 'next.daily' && daily.playDaily === true, 'an unplayed daily invites to play it');
  const countdown = pick();
  ok(countdown.key === 'next.countdown' && countdown.params.hours === 5 && countdown.params.minutes === 7 && !countdown.playDaily, 'otherwise the next daily countdown shows');
}

console.log('2) whatNextLine priority and edges');
{
  const everything = { after: [row('jobs3', 2, 3), row('tips2', 0, 2)], streak: { current: 4, lastDay: TODAY }, dailyPlayed: false };
  ok(pick(everything).key === 'next.goal', 'goal beats streak and daily');
  ok(pick({ ...everything, after: baseInput.after }).key === 'next.streak', 'streak beats daily');
  ok(pick({ streak: { current: 4, lastDay: '2026-12-04' }, dailyPlayed: false }).key === 'next.daily', 'a streak from another day is ignored');
  ok(pick({ streak: { current: 0, lastDay: TODAY }, dailyPlayed: false }).key === 'next.daily', 'a zero streak is ignored');
  ok(pick({ after: [row('jobs3', 3, 3, true), row('tips2', 0, 2)], dailyPlayed: false }).key === 'next.daily', 'a moved goal that is done is skipped');
  ok(pick({ before: null, after: [row('jobs3', 2, 3)], dailyPlayed: false }).key === 'next.daily', 'a missing snapshot counts as no goal moved');
  ok(pick({ before: [row('tips2', 0, 2)], after: [row('jobs3', 2, 3)], dailyPlayed: false }).key === 'next.daily', 'a goal absent from the snapshot counts as not moved');
}

console.log('3) goalProgressRows');
{
  const { context } = buildSandbox();
  context.goals = [{ id: 'jobs3', target: 3 }, { id: 'tips2', target: 2 }];
  context.state = { done: [false, true] };
  context.record = { jobs3: 9, tips2: 1 };
  const rows = plain(vm.runInContext('goalProgressRows(goals, state, record)', context));
  ok(JSON.stringify(rows) === JSON.stringify([row('jobs3', 3, 3, false), row('tips2', 1, 2, true)]), 'rows cap progress at the target and carry done');
}

console.log('4) renderWhatNext');
{
  const sandbox = buildSandbox({ runConfig: null });
  vm.runInContext('snapshotWhatNextGoals()', sandbox.context);
  sandbox.context.loadCareerRecord = () => ({ jobs3: 2, tips2: 0 });
  vm.runInContext('renderWhatNext()', sandbox.context);
  ok(sandbox.nodes['#runResultNextText'].textContent === 'next.goal{"n":1,"goalId":"jobs3","goal":"goal.jobs3"}', 'a goal that moved since the snapshot fills the line with its label');
  ok(!sandbox.nodes['#runResultNext'].classList.contains('hidden'), 'the line is shown');
  ok(sandbox.nodes['#runResultNextPlay'].classList.contains('hidden') && sandbox.nodes['#runResultNextPlay'].onclick === null, 'Play it stays hidden for a goal line');
}
{
  const sandbox = buildSandbox();
  vm.runInContext('renderWhatNext()', sandbox.context);
  const play = sandbox.nodes['#runResultNextPlay'];
  ok(sandbox.nodes['#runResultNextText'].textContent === 'next.daily{}', 'an unplayed daily with no snapshot shows the daily line');
  ok(!play.classList.contains('hidden'), 'Play it shows for the daily line');
  play.onclick();
  ok(sandbox.launches.length === 1 && sandbox.launches[0].challengeId === 'daily:2026-12-05' && sandbox.launches[0].practice === false, 'Play it launches today daily');
}
{
  const finishedToday = buildSandbox({ challengeLocalBest: () => ({ score: 10 }) });
  vm.runInContext('renderWhatNext()', finishedToday.context);
  ok(finishedToday.nodes['#runResultNextText'].textContent.startsWith('next.countdown'), 'a stored daily best counts as played');
  const quitDaily = buildSandbox({ runConfig: { challengeId: 'daily:2026-12-05' } });
  vm.runInContext('renderWhatNext()', quitDaily.context);
  ok(quitDaily.nodes['#runResultNextText'].textContent.startsWith('next.countdown'), 'a daily run counts as played even when quit');
  const noDaily = buildSandbox({ localChallenges: () => ({ daily: null }) });
  vm.runInContext('renderWhatNext()', noDaily.context);
  ok(noDaily.nodes['#runResultNextPlay'].classList.contains('hidden'), 'no daily definition never offers Play it');
  const gatedDaily = buildSandbox({ spExtraModesOn: () => false });
  vm.runInContext('renderWhatNext()', gatedDaily.context);
  ok(gatedDaily.nodes['#runResultNext'].classList.contains('hidden'), 'spExtraModes off hides the daily suggestion line');
  const gatedCountdown = buildSandbox({ spExtraModesOn: () => false, challengeLocalBest: () => 900 });
  vm.runInContext('renderWhatNext()', gatedCountdown.context);
  ok(gatedCountdown.nodes['#runResultNext'].classList.contains('hidden'), 'spExtraModes off hides the next daily countdown line');
}

finish();
