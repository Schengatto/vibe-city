import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHarness, plain } from './career-panel-kit.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const PANEL_FILES = ['career-panel.js', 'career-panel-model.js', 'career-panel-dot.js', 'career-panel-view.js', 'career-panel-wardrobe.js'].map(name => 'js/ui/' + name);
const html = read('index.html');
const i18nSource = read('js/core/i18n.js');
const italianBlock = i18nSource.slice(0, i18nSource.indexOf('\n  en: {'));
const englishBlock = i18nSource.slice(i18nSource.indexOf('\n  en: {'));

console.log('1) i18n parity');
{
  const usedKeys = new Set([...PANEL_FILES.flatMap(file => [...read(file).matchAll(/'(career\.[A-Za-z.]+)'/g)].map(match => match[1])), ...[...html.matchAll(/data-i18n(?:-aria)?="(career\.[A-Za-z.]+)"/g)].map(match => match[1])]);
  ok(usedKeys.size >= 25, `the panel uses ${usedKeys.size} career.* keys`);
  const missing = language => [...usedKeys].filter(key => !language.includes(`'${key}':`));
  ok(missing(italianBlock).length === 0, 'every career.* key exists in it: ' + missing(italianBlock).join(','));
  ok(missing(englishBlock).length === 0, 'every career.* key exists in en: ' + missing(englishBlock).join(','));
  const careerLines = italianBlock.split('\n').filter(line => line.includes("'career."));
  ok(careerLines.length > 0 && !careerLines.some(line => /turno|turni/i.test(line)), 'the Italian career copy never says turno or turni');
}

console.log('2) markup and wiring');
{
  const rankTag = html.slice(html.indexOf('<div id="menuRank"'), html.indexOf('>', html.indexOf('<div id="menuRank"')));
  ok(rankTag.includes('role="button"') && rankTag.includes('tabindex="0"') && rankTag.includes('data-i18n-aria="career.open"') && rankTag.includes('aria-label='), '#menuRank is a focusable button with an i18n aria label');
  ok(/const PANELS = \[[^\]]*'careerPanel'/.test(read('js/ui/ui-menu.js')), 'careerPanel is registered in PANELS');
  ok(html.includes('<div id="careerPanel" class="menu-screen hidden">') && html.includes('id="careerBack"') && html.includes('id="careerContent"'), '#careerPanel markup exists with back button and content');
  const scriptAt = file => html.indexOf(`<script src="js/ui/${file}"></script>`);
  const order = ['career-panel-model.js', 'career-panel-dot.js', 'career-panel-view.js', 'career-panel-wardrobe.js', 'career-panel.js'].map(scriptAt);
  ok(order.every((at, index) => at > 0 && (index === 0 || at > order[index - 1])) && order[0] > html.indexOf('achievements-panel-view.js'), 'career panel scripts load in order after the achievements panel');
  const firstMedia = html.indexOf('@media (max-width:760px) {');
  const mobileAt = html.indexOf('    #careerPanel { padding:16px;');
  ok(mobileAt > html.lastIndexOf('#achPanel .ach-grid { grid-template-columns:repeat(auto-fill, minmax(88px, 1fr)); }') && mobileAt > firstMedia, 'the career 760px rules sit after the shared mobile block');
  ok(html.includes('#careerPanel .cp-swatch { width:44px; height:44px;') && html.includes('#careerPanel .cp-link { min-height:44px;') && html.includes('.cp-title-select { min-height:44px;'), 'tap targets are at least 44px');
  ok(html.includes('#menuRank.has-dot::after'), 'the dot has a style');
}

console.log('3) storage and replay bundle');
{
  const validatorSources = read('js/core/storage-move.js') + read('js/core/import-validators.js');
  ok(!validatorSources.includes('careerPanelSeen'), 'the panel marker is device-local, not importable');
  const { SIM_FILES } = require('./sim-runtime.js');
  ok(Array.isArray(SIM_FILES) && !SIM_FILES.some(file => /career-panel/.test(file)), 'the replay bundle holds no panel file');
  ok(JSON.parse(read('server/package.json')).scripts.test.includes('test-career-panel.mjs') && JSON.parse(read('server/package.json')).scripts.test.includes('test-career-panel-static.mjs'), 'both test files run in npm test');
}

console.log('4) pure helpers');
{
  const harness = createHarness();
  const call = (name, ...args) => { harness.context.__args = args; return plain(harness.run(`${name}(...__args)`)); };
  const at = (hour, minute, second = 0) => Date.UTC(2026, 11, 5, hour, minute, second);
  ok(JSON.stringify(call('careerResetCountdown', at(0, 0))) === '{"hours":24,"minutes":0}', 'countdown at midnight shows a full day');
  ok(JSON.stringify(call('careerResetCountdown', at(23, 59, 30))) === '{"hours":0,"minutes":1}', 'countdown rounds a partial minute up');
  ok(JSON.stringify(call('careerResetCountdown', at(10, 0))) === '{"hours":14,"minutes":0}', 'countdown at 10:00 shows 14h');
  const seen = (day, done, rewards = []) => ({ v: 1, day, done, rewards });
  const progress = (day, done, rewards = []) => ({ day, done, rewards });
  ok(call('careerDotVisible', seen(null, 0), progress('2026-12-05', 0)) === false, 'dot: nothing new');
  ok(call('careerDotVisible', seen(null, 0), progress('2026-12-05', 1)) === true, 'dot: a goal on a fresh marker');
  ok(call('careerDotVisible', seen('2026-12-05', 2), progress('2026-12-05', 2)) === false, 'dot: goals already seen today');
  ok(call('careerDotVisible', seen('2026-12-04', 3), progress('2026-12-05', 1)) === true, 'dot: seen goals from yesterday do not hide today');
  ok(call('careerDotVisible', seen('2026-12-05', 1, ['shirt:1']), progress('2026-12-05', 1, ['shirt:1', 'title:jobs'])) === true, 'dot: a reward not yet seen');
  ok(call('careerDotVisible', seen('2026-12-05', 1, ['shirt:1']), progress('2026-12-05', 1, ['shirt:1'])) === false, 'dot: rewards already seen');
  ok(JSON.stringify(call('careerPanelStreak', { v: 1, current: 5, best: 9, shields: 0, lastDay: '2026-12-03' }, '2026-12-05')) === '{"current":0,"best":9,"shields":0}', 'a lapsed streak shows 0');
  ok(call('careerPanelStreak', { v: 1, current: 5, best: 9, shields: 1, lastDay: '2026-12-03' }, '2026-12-05').current === 5, 'a shield keeps the streak alive for one missed day');
}

console.log('5) size and style');
for (const file of PANEL_FILES) {
  const text = read(file);
  ok(text.split('\n').length <= 181 && !/(^|\s)\/\/|\/\*/.test(text), `${file} stays within 180 lines without comments`);
}
for (const file of ['server/test-career-panel.mjs', 'server/test-career-panel-static.mjs', 'server/career-panel-kit.mjs'])
  ok(read(file).split('\n').length <= 181, `${file} stays within 180 lines`);

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
