import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const readSource = file => fs.readFileSync(path.join(root, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const makeNode = tag => ({
  tag, className: '', textContent: '', title: '', style: {}, children: [], attributes: {},
  append(...nodes) { this.children.push(...nodes); },
  replaceChildren(...nodes) { this.children = nodes; },
  setAttribute(name, value) { this.attributes[name] = value; },
});
const byId = { achCounter: makeNode('span'), achContent: makeNode('div') };
const clickHandlers = {};
const shown = [];
const sandbox = {
  document: { createElement: makeNode },
  $: selector => byId[selector.slice(1)] || null,
  t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
  dateLocale: () => 'en-GB',
  onClick: (id, handler) => { clickHandlers[id] = handler; },
  showPanel: id => shown.push(id),
  openProfileHub: () => shown.push('profileHubPanel'),
};
const context = vm.createContext(sandbox);
for (const file of ['js/achievements/achievements.js', 'js/achievements/achievements-panel.js'])
  vm.runInContext(readSource(file), context, { filename: file });
vm.runInContext('let achProgress = achInitial();', context);
vm.runInContext(readSource('js/achievements/achievements-panel-view.js'), context, { filename: 'achievements-panel-view.js' });

const model = progress => JSON.parse(JSON.stringify(vm.runInContext('achPanelModel', context)(progress)));
const catalogue = JSON.parse(JSON.stringify(vm.runInContext('ACH_CATALOGUE', context)));
const emptyProgress = () => ({ v: 1, unlocked: {}, counters: {}, sets: {} });
const rowOf = (result, id) => result.sections.flatMap(section => section.rows).find(row => row.id === id);
const NOW = 1700000000000;

console.log('empty progress');
const empty = model(emptyProgress());
ok(empty.unlockedCount === 0, 'nothing unlocked');
ok(empty.total === catalogue.length, 'total is the catalogue length');
ok(empty.sections.map(section => section.cat).join() === 'jobs,skill,medals,chaos', 'sections follow category order and skip the empty combo');
ok(empty.sections.flatMap(section => section.rows).length === catalogue.length, 'every catalogue row is listed once');
ok(empty.sections.every(section => section.rows.every(row => row.done === false && row.date === null)), 'no row done or dated');

console.log('rows');
const mixed = model({
  v: 1,
  unlocked: { firstShift: NOW, taxi25: NOW + 1 },
  counters: { taxi25: 25, pizza25: 13 },
  sets: { allRounder: ['taxi', 'pizza', 'fire'] },
});
ok(mixed.unlockedCount === 2, 'unlocked count counts unlocked catalogue ids');
ok(rowOf(mixed, 'firstShift').done && rowOf(mixed, 'firstShift').date === NOW, 'flag row carries done and date');
ok(rowOf(mixed, 'firstShift').bar === null, 'flag row has no bar');
ok(rowOf(mixed, 'pizza25').value === 13 && rowOf(mixed, 'pizza25').goal === 25, 'counter row shows value and goal');
ok(Math.abs(rowOf(mixed, 'pizza25').bar - 13 / 25) < 1e-9, 'counter bar is value over goal');
ok(rowOf(mixed, 'taxi25').bar === 1 && rowOf(mixed, 'taxi25').done, 'finished counter has a full bar');
ok(rowOf(mixed, 'allRounder').value === 3 && rowOf(mixed, 'allRounder').goal === 5, 'set row counts members');
ok(Math.abs(rowOf(mixed, 'allRounder').bar - 0.6) < 1e-9, 'set bar is members over goal');
ok(rowOf(mixed, 'allRounder').done === false && rowOf(mixed, 'allRounder').date === null, 'incomplete set is not done');
ok(model({ ...emptyProgress(), counters: { pizza25: 999 } }).sections[0].rows.find(row => row.id === 'pizza25').bar === 1, 'bar is clamped to 1');
const outOfRange = model({ ...emptyProgress(), counters: { pizza25: -3, taxi25: 30 } });
ok(rowOf(outOfRange, 'pizza25').value === 0 && rowOf(outOfRange, 'pizza25').bar === 0, 'negative counter displays as 0');
ok(rowOf(outOfRange, 'taxi25').value === 25 && rowOf(outOfRange, 'taxi25').bar === 1, 'counter above goal displays as goal');
ok(mixed.sections[0].rows[0].id === 'firstShift', 'rows keep catalogue order inside a section');

console.log('unknown and corrupt data');
const withUnknown = model({ v: 1, unlocked: { firstShift: NOW, ghost: NOW }, counters: { ghost: 4 }, sets: { ghost: ['a'] } });
ok(withUnknown.unlockedCount === 1, 'unknown stored ids are not counted');
ok(!rowOf(withUnknown, 'ghost'), 'unknown stored ids are not listed');
for (const garbage of [undefined, null, 'text', 7, [], {}, { v: 1 }, { unlocked: null, counters: 'x', sets: 3 }, { unlocked: [], counters: [], sets: [] }]) {
  const result = model(garbage);
  ok(result.unlockedCount === 0 && result.total === catalogue.length && result.sections.length === 4, `survives ${JSON.stringify(garbage)}`);
}
const badValues = model({ v: 1, unlocked: {}, counters: { pizza25: 'many', taxi25: NaN }, sets: { garage: 'abc', allRounder: { a: 1 } } });
ok(rowOf(badValues, 'pizza25').value === 0 && rowOf(badValues, 'garage').value === 0 && rowOf(badValues, 'allRounder').value === 0, 'malformed counters and sets read as zero');
ok(model({ v: 1, unlocked: { pizza25: NOW } }).unlockedCount === 1, 'missing counters and sets fields are tolerated');

console.log('purity');
const frozen = Object.freeze({ v: 1, unlocked: Object.freeze({ firstShift: NOW }), counters: Object.freeze({}), sets: Object.freeze({}) });
ok(model(frozen).unlockedCount === 1, 'frozen progress is read without mutation');

console.log('render');
vm.runInContext('achProgress = { v: 1, unlocked: { firstShift: 1700000000000 }, counters: { pizza25: 13 }, sets: {} }; achRenderPanel();', context);
ok(byId.achCounter.textContent === `ach.progress:${JSON.stringify({ n: 1, total: catalogue.length })}`, 'header counter uses ach.progress with n and total');
ok(byId.achContent.children.length === 4, 'one section node per rendered category');
const jobsSection = byId.achContent.children[0];
ok(jobsSection.children[0].textContent === 'ach.cat.jobs', 'section starts with its category title');
const firstRow = jobsSection.children[1];
const pizzaRow = jobsSection.children.slice(1).find(node => node.children[1].children[0].textContent === 'ach.pizza25.name');
ok(firstRow.className === 'ach-row done' && pizzaRow.className === 'ach-row locked', 'locked rows get the locked class');
const statusOf = row => row.children[2];
ok(statusOf(firstRow).children.some(node => node.className === 'ach-date' && node.textContent.includes('2023')), 'unlocked row shows a localised date');
ok(statusOf(pizzaRow).children.some(node => node.className === 'ach-count' && node.textContent === '13/25'), 'counter row shows n/goal');
const barNode = statusOf(pizzaRow).children.find(node => node.className === 'ach-bar');
ok(barNode && barNode.children[0].style.width === '52%', 'counter bar fill width follows the fraction');
ok(!statusOf(firstRow).children.some(node => node.className === 'ach-bar'), 'flag row has no bar');
vm.runInContext("achProgress = { v: 1, unlocked: { firstShift: 'bad' }, counters: {}, sets: {} }; achRenderPanel();", context);
const badDateRow = byId.achContent.children[0].children[1];
ok(badDateRow.className === 'ach-row done' && !badDateRow.children[2].children.some(node => node.className === 'ach-date'), 'invalid stored date renders no empty date span');
vm.runInContext('achProgress = null; achRenderPanel();', context);
ok(byId.achContent.children.length === 4 && byId.achCounter.textContent.includes('"n":0'), 'render survives a null progress');

console.log('wiring');
clickHandlers.achBtn();
ok(shown.includes('achPanel'), 'achBtn opens achPanel');
clickHandlers.achBack();
ok(shown.at(-1) === 'profileHubPanel', 'achBack returns to the profile hub');

console.log('markup');
const html = readSource('index.html');
const profileHub = html.slice(html.indexOf('<div id="profileHubPanel"'), html.indexOf('<div id="mpPanel"'));
ok(profileHub.indexOf('id="achBtn"') >= 0 && profileHub.indexOf('id="achBtn"') < profileHub.indexOf('id="boardBtn"'), 'achBtn is the first card of the profile hub');
ok(/id="achBtn"[^>]*>\s*<span class="hub-icon"><svg[^>]*><use href="#ph-medal"/.test(html), 'achBtn uses the medal icon');
ok(html.includes('id="achPanel" class="menu-screen hidden"') && html.includes('id="achBack"') && html.includes('id="achContent"') && html.includes('id="achCounter"'), 'achPanel markup is present');
ok(html.indexOf('js/ui/ui-settings.js') < html.indexOf('js/achievements/achievements-panel.js') && html.indexOf('achievements-panel.js') < html.indexOf('achievements-panel-view.js'), 'panel scripts load after ui-settings, model before view');
ok(/const PANELS = \[[^\]]*'achPanel'/.test(readSource('js/ui/ui-menu.js')), 'achPanel is registered in PANELS');
for (const file of ['js/achievements/achievements-panel.js', 'js/achievements/achievements-panel-view.js'])
  ok(readSource(file).split('\n').length <= 180, `${file} stays within 180 lines`);

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
