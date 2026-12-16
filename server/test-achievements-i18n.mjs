import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const read = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
const STR = new Function('localStorage', 'navigator', 'document',
  read('core/i18n.js') + '\n;return STR;')({ getItem: () => null, setItem() {} }, { language: 'it' }, undefined);
const context = vm.createContext({});
for (const file of ['achievements/achievements-freight-rules.js', 'achievements/achievements-rules.js', 'achievements/achievements.js']) vm.runInContext(read(file), context, { filename: file });
const catalogueIds = vm.runInContext('ACH_CATALOGUE.map(row => row.id)', context);
const isText = value => typeof value === 'string' && value.trim().length > 0;

console.log('catalogue texts');
for (const lang of ['it', 'en']) {
  const catalog = STR[lang];
  const missing = catalogueIds.flatMap(id => [`ach.${id}.name`, `ach.${id}.desc`]).filter(key => !isText(catalog[key]));
  if (missing.length) console.log(`   missing in ${lang}:`, missing);
  ok(!missing.length, `every catalogue id has ach.<id>.name and ach.<id>.desc in STR.${lang}`);
  ok(isText(catalog['ach.toast']), `ach.toast in STR.${lang}`);
  const panelKeys = ['menu.achievements', 'ach.title', 'ach.progress', 'ach.unlocked', ...['jobs', 'skill', 'medals', 'chaos', 'combo', 'freight'].map(cat => `ach.cat.${cat}`)];
  const missingPanelKeys = panelKeys.filter(key => !isText(catalog[key]));
  ok(!missingPanelKeys.length, `achievements panel keys in STR.${lang}` + (missingPanelKeys.length ? ': ' + missingPanelKeys.join(', ') : ''));
  ok(catalog['ach.progress'].includes('{n}') && catalog['ach.progress'].includes('{total}'), `ach.progress takes n and total in STR.${lang}`);
  ok(catalog['ach.unlocked'].includes('{date}'), `ach.unlocked takes date in STR.${lang}`);
  const orphans = Object.keys(catalog).filter(key => /^ach\.[^.]+\.(name|desc)$/.test(key) && !catalogueIds.includes(key.split('.')[1]));
  ok(!orphans.length, `no ach.<id> texts for ids outside the catalogue in STR.${lang}` + (orphans.length ? ': ' + orphans.join(', ') : ''));
}
const names = lang => catalogueIds.map(id => STR[lang][`ach.${id}.name`]);
ok(new Set(names('it')).size === catalogueIds.length && new Set(names('en')).size === catalogueIds.length, 'achievement names are unique in each language');
ok(catalogueIds.length >= 25, 'catalogue holds at least the 25 base achievements');

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
