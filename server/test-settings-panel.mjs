import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { readUiSource } from './render-test-kit.mjs';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const uiSource = readUiSource();
const kitSource = fs.readFileSync(path.join(rootDir, 'js', 'ui/menu-kit.js'), 'utf8');
const musicSource = fs.readFileSync(path.join(rootDir, 'js', 'audio/music.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const sliceBetween = (source, from, to) => {
  const start = source.indexOf(from);
  return start < 0 ? '' : source.slice(start, source.indexOf(to, start + from.length));
};
const settingsMarkup = sliceBetween(html, '<div id="settingsPanel"', '<div id="boardPanel"');
const openBody = sliceBetween(uiSource, "onClick('settingsBtn'", "onClick('settingsSave'");
const saveBody = sliceBetween(uiSource, "onClick('settingsSave'", "onClick('settingsBack'");
const backLine = sliceBetween(uiSource, "onClick('settingsBack'", '\n');

const context = { document: { getElementById: () => null, querySelectorAll: () => [] }, t: key => key };
vm.createContext(context);
vm.runInContext(kitSource, context);
const pendingSettingsKeys = (saved, draft) => [...context.pendingSettingsKeys(saved, draft)];

console.log('1) pending settings');
{
  const saved = { name: 'Ada', lang: 'it', audio: 'on', music: 'on' };
  ok(JSON.stringify(pendingSettingsKeys(saved, { ...saved })) === '[]', 'no change gives no pending key');
  ok(JSON.stringify(pendingSettingsKeys(saved, { ...saved, lang: 'en', audio: 'off' })) === JSON.stringify(['set.pendingLang', 'set.pendingAudio']), 'language and audio changed, in order');
  ok(JSON.stringify(pendingSettingsKeys(saved, { ...saved, name: 'Ada ' })) === '[]', 'the name compares trimmed values');
  ok(JSON.stringify(pendingSettingsKeys(saved, { name: 'Bob', lang: 'en', audio: 'off', music: 'off' })) === JSON.stringify(['set.pendingName', 'set.pendingLang', 'set.pendingAudio', 'set.pendingMusic']), 'every field changed, in form order');
}

console.log('2) settings markup');
{
  ok(/<div id="settingsPanel" class="menu-screen[ "]/.test(html), 'settings is a menu screen');
  ok(/class="scr-head"[^]*?id="settingsBack" class="back-arrow"/.test(settingsMarkup), 'back is the header arrow');
  ok(!settingsMarkup.includes('<select'), 'no select left in the settings panel');
  for (const inputId of ['setLang', 'setAudio', 'setMusic']) {
    ok(settingsMarkup.includes(`<div class="seg" data-input="${inputId}"`) && settingsMarkup.includes(`<input type="hidden" id="${inputId}"`), `${inputId} is a hidden input behind a segmented control`);
  }
  ok(['id="setName"', 'id="setNameCount"', 'id="setNameError"'].every(id => settingsMarkup.includes(id)), 'name field with counter and inline error');
  ok(/<footer class="setup-foot">[^]*id="settingsSummary"[^]*id="settingsSave" class="btn-gold"/.test(settingsMarkup), 'footer holds the summary and the gold save button');
}

console.log('3) settings wiring');
{
  ok(['setLang', 'setAudio', 'setMusic'].every(id => openBody.includes(`setSegmentValue('${id}'`)), 'opening settings syncs the three segments');
  ok(openBody.includes("refreshNameField('setName', 'setNameCount', 'setNameError')"), 'opening settings refreshes the name field');
  ok(saveBody.includes('validatePlayerName(') && saveBody.includes("showNameError('setName', 'setNameError'"), 'save validates the name with an inline error');
  const musicHandler = /musicButton\.addEventListener\('click', (\w+)\)/.exec(musicSource);
  ok(musicHandler && saveBody.includes(musicHandler[1] + '()'), 'save applies music through the corner button handler');
  ok(/function toggleMenuMusic\(\)[^]*?store\.set\('music', musicOn\)/.test(musicSource), 'that handler stores the music key');
  ok(/storePlayerName\(name\)[^]*setLang\([^]*applyAudioSetting\(\)[^]*toggleMenuMusic\(\)[^]*showMenu\(\)/.test(saveBody), 'save order: name, language, audio, music, home');
  ok(backLine.trim() === "onClick('settingsBack', showMenu);", 'back stores nothing');
}

const howtoMarkup = sliceBetween(html, '<div id="howtoPanel"', '<div id="credits"');
const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
const i18nSource = fs.readFileSync(path.join(rootDir, 'js', 'core/i18n.js'), 'utf8');

console.log('4) how to play tabs');
{
  ok(/<div id="howtoPanel" class="menu-screen[ "]/.test(html), 'how to play is a menu screen');
  ok(/class="scr-head"[^]*?id="howtoBack" class="back-arrow"/.test(howtoMarkup), 'back is the header arrow');
  ok(/id="howtoTabs"[^>]*role="tablist"/.test(howtoMarkup), 'the tabs are a tablist');
  ok(howtoMarkup.includes('data-i18n="howto.goal"') && howtoMarkup.indexOf('data-i18n="howto.goal"') < howtoMarkup.indexOf('role="tabpanel"'), 'the goal lead sits above the panels');
  const tabs = [...howtoMarkup.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map(match => match[0]);
  ok(tabs.length === 3, 'three tabs');
  const panelIds = { jobs: 'howtoJobs', city: 'howtoCity', controls: 'howtoControls' };
  for (const [tabId, panelId] of Object.entries(panelIds)) {
    const tab = tabs.find(tag => tag.includes(`data-tab="${tabId}"`)) || '';
    ok(tab.includes(`aria-controls="${panelId}"`) && /aria-selected="(true|false)"/.test(tab), `tab ${tabId} controls ${panelId}`);
    ok(new RegExp(`id="${panelId}"[^>]*role="tabpanel"`).test(howtoMarkup), `${panelId} is a tabpanel`);
  }
  ok(howtoMarkup.includes('class="howto-kb"') && howtoMarkup.includes('class="howto-touch"'), 'both control columns are in the markup');
  ok(/<kbd class="keycap">/.test(i18nSource), 'keys render as keycaps');
  const hidingRules = [...css.matchAll(/([^{}]*)\{([^}]*)\}/g)].filter(([, selector, body]) => /body\.touch|:not\(\.touch\)/.test(selector) && /#howtoPanel/.test(selector) && /display\s*:\s*none/.test(body));
  ok(hidingRules.every(([, selector]) => !/\.howto-(kb|touch)\s*(,|$)/.test(selector.trim())), 'no rule hides a control column by device');
  ok(/body\.touch #howtoPanel \.howto-touch \{[^}]*order:-1/.test(css), 'touch devices see the touch column first');
  const controlsPanel = sliceBetween(howtoMarkup, 'id="howtoControls"', '</section>');
  ok(controlsPanel.includes('data-i18n="howto.volume"'), 'the volume tip sits under the controls');
  ok(/function selectHowtoTab\(tabId\)/.test(uiSource) && /onClick\('howtoBtn', \(\) => \{[^}]*selectHowtoTab\('jobs'\)/.test(uiSource), 'opening how to play selects the jobs tab');
  ok(/ArrowRight/.test(uiSource) && /ArrowLeft/.test(uiSource), 'arrow keys move between tabs');
}

console.log('5) how to play copy');
{
  const context = { localStorage: { getItem: () => null, setItem() {} }, navigator: { language: 'it-IT' } };
  vm.createContext(context);
  vm.runInContext(i18nSource + '\n;globalThis.catalog = STR;', context);
  const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{23E9}-\u{23FA}\u{FE0F}]/u;
  for (const lang of ['it', 'en']) {
    const howtoEntries = Object.entries(context.catalog[lang]).filter(([key]) => key.startsWith('howto.'));
    ok(howtoEntries.length > 30, `${lang} has the how to play strings`);
    ok(howtoEntries.every(([, value]) => !emoji.test(String(value))), `${lang} how to play strings carry no emoji`);
    const order = howtoEntries.map(([key]) => key).filter(key => /^howto\.(job|city|kb|t)\d+$/.test(key));
    const expected = [1, 2, 3, 4, 5].map(n => 'howto.job' + n).concat([1, 2, 3, 4, 5, 6].map(n => 'howto.city' + n), [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => 'howto.kb' + n), [1, 2, 3, 4, 5, 6, 7].map(n => 'howto.t' + n));
    ok(JSON.stringify(order) === JSON.stringify(expected), `${lang} keeps the LIBRE-44 order`);
  }
  const markupOrder = [...howtoMarkup.matchAll(/data-i18n(?:-html)?="(howto\.(?:job|city|kb|t)\d+)"/g)].map(match => match[1]);
  ok(markupOrder.join() === ['job1', 'job2', 'job3', 'job4', 'job5', 'city1', 'city2', 'city3', 'city4', 'city5', 'city6', 'kb1', 'kb2', 'kb3', 'kb4', 'kb5', 'kb6', 'kb7', 'kb8', 'kb9', 't1', 't2', 't3', 't4', 't5', 't6', 't7'].map(key => 'howto.' + key).join(), 'the markup keeps the LIBRE-44 order');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
