import fs from 'node:fs';
import path from 'node:path';
import { createHarness, plain, source } from './career-panel-kit.mjs';
import runtime from './sim-runtime.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const TODAY = '2026-12-05';
const ROOT = path.join(runtime.JS_DIR, '..');

function stripHarness(overrides = {}) {
  const harness = createHarness(overrides);
  const { elements, context } = harness;
  for (const id of ['todayStrip', 'todayGoals', 'todayStreak', 'todayDaily', 'careerToast']) elements[id] = context.document.createElement('div');
  harness.run('var spExtraModesOn = () => true;');
  harness.run(source('challenges/challenge-panel.js'));
  harness.run(source('ui/today-strip-model.js'));
  harness.run(source('ui/today-strip.js'));
  harness.dailyId = () => harness.run('localChallenges(Date.now()).daily.id');
  harness.model = () => plain(harness.run('todayStripModel(Date.now())'));
  harness.seedRecord = change => {
    const record = plain(harness.run('loadCareerRecord()'));
    change(record);
    harness.seed('careerStats', record);
  };
  return harness;
}

console.log('1) model_fresh_install');
{
  const harness = stripHarness();
  const model = harness.model();
  ok(model.goals.length === 3, 'three goal rows');
  ok(model.goals.every(goal => goal.progress === 0 && goal.done === false && goal.target >= 1), 'fresh install has no progress');
  ok(model.streak.current === 0 && model.streak.playedToday === false, 'no streak and not played today');
  ok(model.daily.played === false, 'daily not played');
  ok(model.daily.countdown.hours === 14 && model.daily.countdown.minutes === 0, 'countdown to the UTC reset at 10:00 is 14h 00m');
}

console.log('2) model_goal_progress');
{
  const harness = stripHarness();
  const [first, second, third] = harness.model().goals;
  harness.seedRecord(record => { record.runsCompleted += 2; record.runs.race += 1; record.runs.daily += 5; });
  const model = harness.model();
  ok(model.goals.map(goal => goal.id).join() === [first, second, third].map(goal => goal.id).join(), 'same three goals');
  ok(model.goals[0].progress === model.goals[0].target, 'progress is capped at the target');
  ok(model.goals[1].progress === 1 && model.goals[2].progress === 2 && model.goals[2].target === 3, 'mid-progress rows show progress/target');
  ok(model.goals.every(goal => goal.done === false), 'no goal is done before settlement');
}

console.log('3) model_all_done');
{
  const harness = stripHarness();
  harness.model();
  const state = harness.stored('careerGoals');
  state.done = [true, true, true];
  harness.seed('careerGoals', state);
  ok(harness.model().goals.every(goal => goal.done === true), 'all rows are done');
}

console.log('4) model_streak_and_played_today');
{
  const harness = stripHarness();
  harness.seed('careerStreak', { v: 1, current: 4, best: 6, shields: 0, lastDay: '2026-12-04' });
  let model = harness.model();
  ok(model.streak.current === 4 && model.streak.playedToday === false, 'streak alive from yesterday, not yet played today');
  harness.seedRecord(record => { record.lastDay = TODAY; record.firstDay = TODAY; });
  ok(harness.model().streak.playedToday === true, 'record lastDay today means played today');
  harness.seed('careerStreak', { v: 1, current: 4, best: 6, shields: 0, lastDay: '2026-12-01' });
  ok(harness.model().streak.current === 0, 'lapsed streak shows 0');
}

console.log('5) model_daily');
{
  const harness = stripHarness();
  ok(harness.model().daily.played === false, 'daily not played without a local best');
  harness.seed('dailyBests', { [harness.dailyId()]: { score: 120 } });
  ok(harness.model().daily.played === true, 'daily played with a local best');
  harness.seed('dailyBests', { 'daily-2026-12-04': { score: 120 } });
  ok(harness.model().daily.played === false, 'yesterday best does not count');
  harness.clock.now = Date.UTC(2026, 11, 5, 23, 30);
  ok(JSON.stringify(harness.model().daily.countdown) === '{"hours":0,"minutes":30}', 'countdown follows the clock');
}

console.log('6) welcome_back_text');
{
  const run = (...args) => plain(stripHarness().run(`welcomeBackText(${args.map(arg => JSON.stringify(arg)).join(',')})`));
  ok(run(null, TODAY, 3, null) === null, 'first visit gives nothing');
  ok(run(TODAY, TODAY, 3, null) === null, 'same day gives nothing');
  ok(run('2026-12-04', TODAY, 3, TODAY) === null, 'already shown today gives nothing');
  const withStreak = run('2026-12-04', TODAY, 3, '2026-11-30');
  ok(withStreak.key === 'today.welcomeStreak' && withStreak.params.n === 3, 'earlier day with a streak');
  const noStreak = run('2026-12-01', TODAY, 0, null);
  ok(noStreak.key === 'today.welcomeNew', 'earlier day with streak 0');
}

console.log('7) render_and_welcome');
{
  const harness = stripHarness();
  harness.seed('careerStreak', { v: 1, current: 4, best: 6, shields: 0, lastDay: '2026-12-04' });
  harness.run('renderTodayStrip()');
  const { elements } = harness;
  const chips = elements.todayGoals.children;
  ok(chips.length === 3 && chips.every(chip => /^0\/\d+$/.test(chip.textContent)), 'three chips show progress/target');
  ok(chips.every((chip, index) => chip.title === harness.run(`t('goal.' + currentGoals().goals[${index}].id)`)), 'chip title is the goal label');
  ok(elements.todayStreak.textContent === 'Day 4 streak - play today to keep it', 'streak keep text');
  ok(elements.todayDaily.textContent === 'Daily challenge: 14h 0m left', 'daily countdown text');
  harness.seedRecord(record => { record.lastDay = TODAY; });
  harness.seed('dailyBests', { [harness.dailyId()]: { score: 50 } });
  harness.run('renderTodayStrip()');
  ok(elements.todayStreak.textContent === 'Day 4 streak' && elements.todayDaily.textContent === 'Daily challenge done', 'played today texts');
  harness.seed('careerStreak', { v: 1, current: 0, best: 6, shields: 0, lastDay: null });
  harness.run('renderTodayStrip()');
  ok(elements.todayStreak.textContent === 'Start a streak today', 'no streak text');
  ok(!elements.todayDaily.classList.contains('hidden'), 'daily line visible with spExtraModes on');
  harness.run('spExtraModesOn = () => false; renderTodayStrip()');
  ok(elements.todayDaily.classList.contains('hidden'), 'daily line hidden with spExtraModes off');
  harness.run('spExtraModesOn = () => true');

  harness.seed('careerStreak', { v: 1, current: 4, best: 6, shields: 0, lastDay: '2026-12-04' });
  harness.run("showWelcomeBack('2026-12-04')");
  ok(elements.careerToast.textContent === 'Welcome back! Day 4 streak', 'welcome toast shown');
  ok(harness.stored('welcomeBackDay') === TODAY, 'shown day stored');
  elements.careerToast.textContent = '';
  harness.run("showWelcomeBack('2026-12-04')");
  ok(elements.careerToast.textContent === '', 'no second toast the same day');
}

console.log('8) wiring');
{
  const menu = fs.readFileSync(path.join(runtime.JS_DIR, 'ui/ui-menu.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok(menu.indexOf('loadCareerRecord().lastDay') > 0 && menu.indexOf('loadCareerRecord().lastDay') < menu.indexOf('careerPlayFlush()'), 'showMenu reads the last play day before the play flush can stamp today');
  ok(/function openProfileHub\(\) \{[^}]*renderTodayStrip\(\);/.test(menu) && /function showMenu\(\) \{[^}]*showWelcomeBack\(lastPlayDay\);/.test(menu), 'the profile hub renders the strip and showMenu the welcome back');
  ok(/id="todayStrip" role="button" tabindex="0" data-i18n-aria="career.open"/.test(html), 'strip is a keyboard button with an i18n label');
  const profileHub = html.slice(html.indexOf('<div id="profileHubPanel"'), html.indexOf('<div id="mpPanel"'));
  ok(profileHub.indexOf('id="menuRank"') > 0 && profileHub.indexOf('id="menuRank"') < profileHub.indexOf('id="todayStrip"') && profileHub.indexOf('id="todayStrip"') < profileHub.indexOf('id="achBtn"'), 'strip sits in the profile hub right after the rank card');
  const order = ['career-panel-model.js', 'today-strip-model.js', 'career-panel.js', 'today-strip.js', 'ui-startup.js'].map(file => html.indexOf('js/ui/' + file));
  ok(order.every((position, index) => position > 0 && (index === 0 || position > order[index - 1])), 'script tags load before the startup');
  const harness = stripHarness();
  harness.elements.todayStrip.onkeydown({ key: 'Enter', preventDefault() {} });
  ok(harness.calls.shown.at(-1) === 'careerPanel', 'Enter opens the career panel');
  harness.elements.todayStrip.onclick();
  ok(harness.calls.shown.at(-1) === 'careerPanel', 'click opens the career panel');
  harness.calls.shown.length = 0;
  harness.elements.todayStrip.onkeydown({ key: 'a', preventDefault() {} });
  ok(harness.calls.shown.length === 0, 'other keys do nothing');
}

console.log('9) career listeners skip the hidden profile hub');
{
  const harness = stripHarness();
  const { elements } = harness;
  ok(harness.run('careerRecordListeners.includes(renderTodayStripWhenShown) && careerGoalListeners.includes(renderTodayStripWhenShown)'), 'record and goal listeners use the shown-only render');
  harness.run('renderTodayStripWhenShown()');
  ok(elements.todayGoals.children.length === 0, 'no profile hub element: the strip is not rendered');
  elements.profileHubPanel = harness.context.document.createElement('div');
  elements.profileHubPanel.classList.add('hidden');
  harness.run('renderTodayStripWhenShown()');
  ok(elements.todayGoals.children.length === 0, 'hidden profile hub: the strip is not rendered');
  elements.profileHubPanel.classList.remove('hidden');
  harness.run('renderTodayStripWhenShown()');
  ok(elements.todayGoals.children.length === 3, 'shown profile hub: the strip renders its three goals');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
