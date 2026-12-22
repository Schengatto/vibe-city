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
  tag, className: '', textContent: '', title: '', type: '', children: [], attributes: {}, listeners: {},
  style: { setProperty(name, value) { this[name] = value; } },
  append(...nodes) { this.children.push(...nodes); },
  replaceChildren(...nodes) { this.children = nodes; },
  setAttribute(name, value) { this.attributes[name] = value; },
  addEventListener(type, handler) { this.listeners[type] = handler; },
});
const byId = { achCounter: makeNode('span'), achContent: makeNode('div'), achDetail: makeNode('div') };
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
  makeIcon: name => ({ ...makeNode('svg'), icon: name }),
};
const context = vm.createContext(sandbox);
for (const file of ['js/achievements/achievements-freight-rules.js', 'js/achievements/achievements-rules.js', 'js/achievements/achievements.js', 'js/achievements/achievements-panel.js', 'js/achievements/achievements-medals.js'])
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
ok(empty.total === catalogue.length && empty.total === 38, `total is the catalogue length of 38 (${empty.total})`);
ok(empty.sections.map(section => section.cat).join() === 'jobs,skill,medals,chaos,combo,freight', 'sections follow category order and include freight');
ok(empty.sections[4].rows.map(row => row.id).join() === 'comboX3,comboX5,comboShift', 'combo section lists the three combo achievements');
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
  ok(result.unlockedCount === 0 && result.total === catalogue.length && result.sections.length === 6, `survives ${JSON.stringify(garbage)}`);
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
ok(byId.achContent.children.length === 6, 'one section node per rendered category');
const jobsSection = byId.achContent.children[0];
ok(jobsSection.children[0].textContent === 'ach.cat.jobs', 'section starts with its category title');
const jobsGrid = jobsSection.children[1];
ok(jobsGrid.className === 'ach-grid' && jobsGrid.children.length === catalogue.filter(row => row.cat === 'jobs').length, 'section holds one medal per achievement in a wrapping grid');
const medalOf = (section, id) => section.children[1].children.find(node => node.children[1].textContent === `ach.${id}.name`);
const firstMedal = medalOf(jobsSection, 'firstShift');
const pizzaMedal = medalOf(jobsSection, 'pizza25');
ok(firstMedal.tag === 'button' && firstMedal.type === 'button', 'a medal is a real button');
ok(firstMedal.className === 'ach-medal metal-bronze done' && pizzaMedal.className === 'ach-medal metal-silver locked', 'medals carry their metal and the done or locked state');
ok(firstMedal.children[0].className === 'ach-ring' && firstMedal.children[0].children[0].children[0].icon === 'briefcase', 'the medallion shows the achievement icon');
ok(firstMedal.children[0].style['--p'] === '1' && pizzaMedal.children[0].style['--p'] === String(13 / 25), 'the ring follows the progress');
ok(pizzaMedal.children.some(node => node.className === 'ach-count' && node.textContent === '13/25'), 'locked counter medal shows n/goal');
ok(!firstMedal.children.some(node => node.className === 'ach-count'), 'unlocked medal shows no count');
ok(!JSON.stringify(byId.achContent).includes('☆') && !JSON.stringify(byId.achContent).includes('★'), 'no star glyphs left');
ok(byId.achDetail.children[0].className === 'ach-detail-hint' && byId.achDetail.children[0].textContent === 'ach.pick', 'detail starts with the pick hint');
pizzaMedal.listeners.click();
ok(pizzaMedal.attributes['aria-pressed'] === 'true' && firstMedal.attributes['aria-pressed'] === 'false', 'tapping a medal selects it');
ok(byId.achDetail.children.map(node => node.textContent).join('|') === 'ach.pizza25.name|ach.pizza25.desc|13/25', 'detail shows name, description and progress');
firstMedal.listeners.click();
ok(byId.achDetail.children[2].className === 'ach-detail-status done' && byId.achDetail.children[2].textContent.startsWith('ach.unlocked:') && byId.achDetail.children[2].textContent.includes('2023'), 'unlocked detail shows the localised date');
vm.runInContext('achRenderPanel();', context);
ok(byId.achDetail.children[0].textContent === 'ach.firstShift.name', 'selection survives a re-render');
vm.runInContext("achProgress = { v: 1, unlocked: { firstShift: 'bad' }, counters: {}, sets: {} }; achRenderPanel();", context);
ok(byId.achDetail.children[2].textContent === 'ach.done', 'invalid stored date falls back to a plain unlocked status');
medalOf(byId.achContent.children[1], 'photoFinish').listeners.click();
ok(byId.achDetail.children[2].textContent === 'ach.locked', 'locked flag medal reads as locked');
vm.runInContext('achProgress = null; achRenderPanel();', context);
ok(byId.achContent.children.length === 6 && byId.achCounter.textContent.includes('"n":0'), 'render survives a null progress');

console.log('wiring');
clickHandlers.achBtn();
ok(shown.includes('achPanel'), 'achBtn opens achPanel');
ok(byId.achDetail.children[0].className === 'ach-detail-hint', 'opening the panel clears the selection');
clickHandlers.achBack();
ok(shown.at(-1) === 'profileHubPanel', 'achBack returns to the profile hub');

console.log('markup');
const html = readSource('index.html');
const profileHub = html.slice(html.indexOf('<div id="profileHubPanel"'), html.indexOf('<div id="mpPanel"'));
ok(profileHub.indexOf('id="achBtn"') >= 0 && !profileHub.includes('id="boardBtn"'), 'achBtn is the card of the profile hub');
ok(/id="achBtn"[^>]*>\s*<span class="hub-icon"><svg[^>]*><use href="#ph-medal"/.test(html), 'achBtn uses the medal icon');
ok(html.includes('id="achPanel" class="menu-screen hidden"') && html.includes('id="achBack"') && html.includes('id="achContent"') && html.includes('id="achCounter"') && html.includes('<div id="achDetail" aria-live="polite"></div>'), 'achPanel markup is present');
ok(html.indexOf('js/ui/ui-settings.js') < html.indexOf('js/achievements/achievements-panel.js') && html.indexOf('achievements-panel.js') < html.indexOf('achievements-medals.js') && html.indexOf('achievements-medals.js') < html.indexOf('achievements-panel-view.js'), 'panel scripts load after ui-settings, models before view');
ok(/const PANELS = \[[^\]]*'achPanel'/.test(readSource('js/ui/ui-menu.js')), 'achPanel is registered in PANELS');
for (const file of ['js/achievements/achievements-panel.js', 'js/achievements/achievements-medals.js', 'js/achievements/achievements-panel-view.js'])
  ok(readSource(file).split('\n').length <= 180, `${file} stays within 180 lines`);

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
