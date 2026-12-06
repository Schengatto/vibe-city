import { createHarness, plain } from './career-panel-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const TODAY = '2026-12-05';
const xpForRankLevel = level => 50 * level * (level + 1);
const textsOf = (harness, className) => harness.content().findAll(className).map(node => node.textContent);

function richHarness(overrides = {}) {
  const harness = createHarness(overrides);
  const record = plain(harness.run('emptyCareerRecord()'));
  Object.assign(record, { runsCompleted: 84, jobsDone: 412, mpWins: 9, tips: 33, bestCombo: 6, daysPlayed: 21, playSeconds: 7380 });
  record.medals.gold = 17;
  harness.seed('careerXp', { v: 1, xp: 1500 });
  harness.seed('careerStats', record);
  harness.seed('careerStreak', { v: 1, current: 5, best: 12, shields: 1, lastDay: TODAY });
  return harness;
}

console.log('1) panel_sections');
{
  const harness = richHarness();
  harness.open();
  ok(harness.calls.shown.at(-1) === 'careerPanel', 'opening shows #careerPanel');
  const badge = harness.content().findAll('rankBadge');
  ok(badge.length === 1 && badge[0].textContent === 'Runner III', 'header holds one full rank badge');
  ok(textsOf(harness, 'cp-xp')[0] === '1,500 XP · next rank at 2,100', 'header shows the XP and the next threshold');
  ok(harness.content().findAll('cp-bar-fill')[0].style.width === '0%', 'XP bar fill follows the level progress');
  ok(textsOf(harness, 'cp-streak')[0] === '5-day streak (best 12) · shield: 1', 'streak line shows current, best and shield');
  const goalRows = harness.content().findAll('cp-goal');
  ok(goalRows.length === 3, 'three daily goals are listed');
  ok(textsOf(harness, 'cp-goal-count').every(text => /^\d+\/\d+$/.test(text)), 'each goal shows n/target');
  ok(JSON.stringify(textsOf(harness, 'cp-goal-xp')) === JSON.stringify(['+56 XP', '+84 XP', '+126 XP']), 'goal XP reflects the streak multiplier');
  ok(textsOf(harness, 'cp-bonus')[0] === 'All three: +84 XP', 'bonus line shows the all-three XP');
  ok(textsOf(harness, 'cp-reset')[0] === 'resets in 14h 00m', 'reset countdown runs to the next UTC midnight');
  const stats = harness.content().findAll('cp-stat').map(cell => cell.textContent);
  ok(stats.length === 8 && stats[0] === '84runs' && stats[1] === '412jobs' && stats[2] === '17gold' && stats[3] === '9online wins' && stats[7] === '2h 03mplay time', 'record row shows runs, jobs, gold, wins and play time');
  ok(textsOf(harness, 'cp-badges-count')[0] === '0/28 unlocked', 'badges show x/28');
  ok(harness.swatches().length === 12, 'wardrobe has 12 shirt swatches');
  ok(harness.content().findAll('cp-title-select').length === 1, 'wardrobe has the title select');
}

console.log('2) panel_locked_hint');
{
  const harness = createHarness();
  harness.open();
  const [first, locked] = harness.swatches();
  ok(first.attributes['aria-label'] === 'Shirt 1' && first.attributes['aria-disabled'] === undefined, 'unlocked swatch is plain');
  ok(locked.title === 'Shirt 2 locked: Reach rank Runner I' && locked.attributes['aria-label'] === locked.title, 'locked swatch shows the unlock condition in title and aria-label');
  ok(locked.attributes['aria-disabled'] === 'true' && locked.className.includes('locked'), 'locked swatch is marked disabled but stays focusable');
  const streakLocked = harness.swatches()[8];
  ok(streakLocked.title.includes('Best streak of 7 days'), 'streak shirt names its condition');
  const hint = () => harness.content().findAll('cp-swatch-hint')[0];
  ok(hint().textContent === '' && hint().attributes['aria-live'] === 'polite', 'the unlock hint starts empty and is announced politely');
  locked.onfocus();
  ok(hint().textContent === 'Shirt 2 locked: Reach rank Runner I', 'keyboard focus shows the unlock condition');
  streakLocked.onclick();
  ok(hint().textContent === streakLocked.title && harness.run('setLookCalls.length') === 0, 'a tap on a locked swatch shows its condition without picking it');
}

console.log('3) panel_pick_shirt');
{
  const harness = createHarness();
  harness.seed('careerXp', { v: 1, xp: xpForRankLevel(6) });
  harness.open();
  harness.swatches()[2].onclick();
  ok(harness.run('setLookCalls.length') === 1 && harness.run('setLookCalls[0].shirt') === 2, 'clicking an unlocked swatch calls setLook');
  ok(JSON.stringify(harness.stored('careerLook')) === '{"v":1,"shirt":2,"title":null}', 'the pick is stored');
  const after = harness.swatches();
  ok(after[2].className.includes('selected') && after[2].attributes['aria-pressed'] === 'true' && !after[0].className.includes('selected'), 'the pick is reflected at once');
  harness.swatches()[5].onclick();
  ok(harness.run('setLookCalls.length') === 1 && harness.stored('careerLook').shirt === 2, 'clicking a locked swatch does nothing');
  const reloaded = createHarness({ storeData: harness.storeData });
  reloaded.open();
  ok(reloaded.swatches()[2].className.includes('selected'), 'the pick survives a reload');
}

console.log('4) title select');
{
  const harness = createHarness();
  const jobIds = plain(harness.run("ACH_CATALOGUE.filter(row => row.cat === 'jobs').map(row => row.id)"));
  harness.run(`achProgress.unlocked = ${JSON.stringify(Object.fromEntries(jobIds.map(id => [id, 1])))}`);
  harness.seed('careerXp', { v: 1, xp: xpForRankLevel(6) });
  harness.open();
  harness.swatches()[1].onclick();
  const select = harness.content().findAll('cp-title-select')[0];
  const titleCount = harness.run('CAREER_TITLES.length');
  ok(select.children.length === titleCount + 1 && select.children[1].value === 'jobs' && !select.children[1].disabled, 'select lists every title plus none, the unlocked one enabled');
  const lockedTitles = select.children.slice(2);
  ok(lockedTitles.length > 0 && lockedTitles.every(option => option.disabled === true && option.selected === false), 'locked titles are disabled options');
  ok(lockedTitles[0].textContent.endsWith('(locked: Complete every achievement: Skill)'), 'a locked title names its unlock condition');
  select.value = 'jobs';
  select.onchange();
  ok(JSON.stringify(harness.stored('careerLook')) === '{"v":1,"shirt":1,"title":"jobs"}', 'picking a title keeps the shirt and stores the title');
}

console.log('5) menu_rank_opens_panel');
{
  const harness = createHarness();
  const card = harness.elements.menuRank;
  card.onclick();
  ok(harness.calls.shown.at(-1) === 'careerPanel', 'click opens the panel');
  harness.calls.shown.length = 0;
  const press = key => card.onkeydown({ key, preventDefault: () => { harness.calls.keysPrevented++; } });
  press('Enter');
  press(' ');
  ok(harness.calls.shown.join() === 'careerPanel,careerPanel' && harness.calls.keysPrevented === 2, 'Enter and Space open the panel');
  press('a');
  ok(harness.calls.shown.length === 2, 'other keys do nothing');
}

console.log('6) panel_view_all_achievements');
{
  const harness = createHarness();
  harness.open();
  const viewAll = harness.content().findAll('cp-link')[0];
  viewAll.onclick();
  ok(harness.calls.shown.at(-1) === 'achPanel' && harness.calls.achRendered === 1, 'view all opens and renders the achievements panel');
  ok(harness.calls.cleared.length === 1, 'view all stops the countdown timer');
}

console.log('7) dot_clears_on_open');
{
  const harness = createHarness();
  const dotOn = () => harness.elements.menuRank.classList.contains('has-dot');
  harness.run('renderCareerDot()');
  ok(!dotOn(), 'no dot for a fresh player');
  const state = plain(harness.run(`freshGoalsState('${TODAY}', loadCareerRecord())`));
  state.done = [true, false, false];
  harness.seed('careerGoals', state);
  ok(harness.run('careerGoalListeners.includes(renderCareerDot) && careerRecordListeners.includes(renderCareerDot)'), 'the dot listens to goal and record changes');
  harness.run('renderCareerDot()');
  ok(dotOn(), 'a completed goal lights the dot');
  const dotDescriptions = () => ['menuRank', 'profileBtn'].map(id => harness.elements[id].attributes['aria-description']);
  ok(dotDescriptions().every(text => text === 'New career progress'), 'a lit dot is described to screen readers on both cards');
  harness.open();
  ok(!dotOn() && harness.stored('careerPanelSeen').done === 1, 'opening the panel clears the dot and stores the marker');
  ok(dotDescriptions().every(text => text === undefined), 'a cleared dot drops the screen-reader description');
  harness.run('renderCareerDot()');
  ok(!dotOn(), 'the dot stays off while nothing new happened');
  state.done = [true, true, false];
  harness.seed('careerGoals', state);
  harness.run('renderCareerDot()');
  ok(dotOn(), 'a second goal brings the dot back');
  harness.open();
  harness.seed('careerXp', { v: 1, xp: xpForRankLevel(3) });
  harness.run('renderCareerDot()');
  ok(dotOn(), 'a new reward brings the dot back');
  harness.seed('careerPanelSeen', { v: 7, junk: true });
  harness.run('renderCareerDot()');
  ok(dotOn(), 'an invalid marker falls back to the default without throwing');
}

console.log('8) countdown timer');
{
  const harness = createHarness();
  harness.open();
  harness.open();
  ok(harness.calls.timers.length === 2 && harness.calls.timers.every(timer => timer.ms === 60000) && harness.calls.cleared.join() === '1', 'reopening replaces the interval, at most once per minute');
  harness.clock.now = Date.UTC(2026, 11, 5, 10, 30);
  harness.calls.timers[1].fn();
  ok(harness.content().findAll('cp-reset')[0].textContent === 'resets in 13h 30m', 'a tick refreshes the countdown');
  const before = harness.content().findAll('cp-reset')[0];
  harness.clock.now = Date.UTC(2026, 11, 6, 0, 5);
  harness.calls.timers[1].fn();
  ok(harness.content().findAll('cp-reset')[0] !== before && harness.content().findAll('cp-reset')[0].textContent === 'resets in 23h 55m', 'a tick after midnight redraws the new day');
  harness.elements.careerBack.onclick();
  ok(harness.calls.cleared.at(-1) === 2 && harness.calls.shown.at(-1) === 'profileHubPanel', 'back clears the interval and returns to the profile hub');
  harness.open();
  harness.elements.careerPanel.classList.add('hidden');
  harness.calls.timers.at(-1).fn();
  ok(harness.calls.cleared.at(-1) === harness.calls.timers.length, 'a tick on a hidden panel clears the interval');
}

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
