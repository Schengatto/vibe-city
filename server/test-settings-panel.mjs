import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const uiSource = fs.readFileSync(path.join(rootDir, 'js', 'ui.js'), 'utf8');
const kitSource = fs.readFileSync(path.join(rootDir, 'js', 'menu-kit.js'), 'utf8');
const musicSource = fs.readFileSync(path.join(rootDir, 'js', 'music.js'), 'utf8');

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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
