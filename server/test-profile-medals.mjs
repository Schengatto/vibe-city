import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const rootDir = path.join(import.meta.dirname, '..');
const readSource = file => fs.readFileSync(path.join(rootDir, file), 'utf8');
const html = readSource('index.html');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const elements = {};
const makeElement = () => ({ textContent: '', style: {}, children: [], replaceChildren(...nodes) { this.children = nodes; } });
for (const id of ['profileEntryBadge', 'profileEntryFill', 'profileEntryXp']) elements[id] = makeElement();
const context = vm.createContext({
  module: undefined,
  t: (key, params) => (key === 'profile.xp' ? `${params.into} / ${params.next} XP` : key === 'rank.tipMax' ? `${params.xp} XP` : key),
  formatXp: xp => Number(xp).toLocaleString('en-US'),
  rankBadgeEl: level => ({ badgeLevel: level }),
  careerXp: () => context.storedXp,
  $: selector => elements[selector.slice(1)] || null,
  storedXp: 0,
});
for (const file of ['js/ui/rank.js', 'js/ui/profile-entry.js', 'js/achievements/achievements-medals.js'])
  vm.runInContext(readSource(file), context, { filename: file });
const run = code => vm.runInContext(code, context);
const entry = xp => JSON.parse(JSON.stringify(run(`profileEntryModel(${xp})`)));

console.log('1) profile entry model');
{
  const start = entry(0);
  ok(start.level === 0 && start.fill === 0 && start.xpInto === 0 && start.xpNext === 100 && !start.atMax, 'a new player starts at an empty bar towards 100 XP');
  const middle = entry(150);
  ok(middle.level === 1 && middle.xpInto === 50 && middle.xpNext === 200 && Math.abs(middle.fill - 0.25) < 1e-9, 'fill is the XP into the rank over the XP the rank needs');
  ok(run('profileEntryXpText(profileEntryModel(150))') === '50 / 200 XP', 'numbers read into / next XP');
  ok(run('profileEntryXpText(profileEntryModel(13250))') === '1,250 / 1,600 XP', 'numbers use the shared XP format');
  const max = entry(27600 + 500);
  ok(max.atMax && max.fill === 1 && max.xpNext === null && max.xpTotal === 28100, 'max rank keeps a full bar and the total');
  ok(run('profileEntryXpText(profileEntryModel(28100))') === '28,100 XP', 'max rank shows only the total');
  for (const garbage of ['NaN', '-5', 'Infinity', 'undefined']) ok(entry(garbage).fill === 0 && entry(garbage).xpTotal === 0, `survives ${garbage}`);
}

console.log('2) render');
{
  context.storedXp = 150;
  run('renderProfileEntry()');
  ok(elements.profileEntryBadge.children[0].badgeLevel === 1, 'badge shows the current rank');
  ok(elements.profileEntryFill.style.transform === 'scaleX(0.25)', 'bar fills with a transform, not a width');
  ok(elements.profileEntryXp.textContent === '50 / 200 XP', 'XP numbers are written');
  context.storedXp = 28100;
  run('renderProfileEntry()');
  ok(elements.profileEntryFill.style.transform === 'scaleX(1)' && elements.profileEntryXp.textContent === '28,100 XP', 'max rank renders a full bar and the total');
}

console.log('3) medal model');
{
  const medal = row => JSON.parse(JSON.stringify(run('achMedalModel')(row)));
  const locked = medal({ id: 'pizza25', done: false, date: null, value: 13, goal: 25, bar: 13 / 25 });
  ok(locked.icon === 'pizza' && locked.metal === 'silver' && !locked.done, 'locked counter keeps its icon and metal');
  ok(Math.abs(locked.progress - 0.52) < 1e-9 && locked.countText === '13/25', 'locked counter shows progress and n/goal');
  const flag = medal({ id: 'photoFinish', done: false, date: null, value: 0, goal: 1, bar: null });
  ok(flag.progress === 0 && flag.countText === '', 'locked flag has no progress and no count');
  const unlocked = medal({ id: 'goldAny', done: true, date: 1700000000000, value: 1, goal: 1, bar: null });
  ok(unlocked.done && unlocked.progress === 1 && unlocked.countText === '' && unlocked.metal === 'gold' && unlocked.date === 1700000000000, 'unlocked medal is full, gold and dated');
  const doneCounter = medal({ id: 'taxi25', done: true, date: 1, value: 25, goal: 25, bar: 1 });
  ok(doneCounter.countText === '' && doneCounter.progress === 1, 'unlocked counter hides the count');
  const unknown = medal({ id: 'ghost', done: false, date: null, value: 0, goal: 1, bar: null });
  ok(unknown.icon === 'medal' && unknown.metal === 'bronze', 'unknown ids fall back to a bronze medal');
}

console.log('4) every achievement has a medal');
{
  const catalogueSource = ['js/achievements/achievements-rules.js', 'js/achievements/achievements-freight-rules.js'].map(readSource).join('\n');
  const ids = [...catalogueSource.matchAll(/\{ id: '([a-zA-Z0-9]+)', cat:/g)].map(match => match[1]);
  const looks = JSON.parse(JSON.stringify(run('ACH_MEDAL_LOOK')));
  ok(ids.length > 0 && ids.every(id => looks[id]), 'each catalogue id has a look');
  ok(Object.values(looks).every(look => html.includes(`<symbol id="ph-${look.icon}"`)), 'each medal icon exists in the sprite');
  ok(Object.values(looks).every(look => ['bronze', 'silver', 'gold'].includes(look.metal)), 'metals are bronze, silver or gold');
  ok(['bronze', 'silver', 'gold'].every(metal => html.includes(`#achPanel .metal-${metal} { --metal:var(--menu-${metal}); }`)), 'each metal maps to a menu token');
}

console.log('5) markup and loading');
{
  const scriptAt = file => html.indexOf(`<script src="js/${file}"></script>`);
  ok(scriptAt('missions/career.js') < scriptAt('ui/profile-entry.js') && scriptAt('ui/profile-entry.js') < scriptAt('ui/ui-menu.js'), 'profile entry loads after career and before the menu');
  const reducedMotion = html.slice(html.indexOf('@media (prefers-reduced-motion:reduce)'), html.indexOf('.mbtn {'));
  ok(reducedMotion.includes('#menuPanel .pc-fill') && reducedMotion.includes('#achPanel .ach-medal'), 'new transitions stop under reduced motion');
  ok(!/linear-gradient/.test(html.slice(html.indexOf('#menuPanel .profile-card'), html.indexOf('#mpPanel, #spHubPanel, #profileHubPanel {'))), 'the profile card uses no gradient');
  for (const file of ['js/ui/profile-entry.js', 'js/achievements/achievements-medals.js'])
    ok(readSource(file).split('\n').length <= 180, `${file} stays within 180 lines`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
