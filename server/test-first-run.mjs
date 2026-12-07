import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { readUiSource } from './render-test-kit.mjs';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const uiSource = readUiSource();
const i18nSource = fs.readFileSync(path.join(rootDir, 'js', 'core/i18n.js'), 'utf8');
const kitSource = fs.readFileSync(path.join(rootDir, 'js', 'ui/menu-kit.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const inOrder = (source, needles) => needles.every((needle, position) => source.indexOf(needle) >= 0 && (position === 0 || source.indexOf(needle) > source.indexOf(needles[position - 1])));
const functionBody = (source, name) => {
  const start = source.indexOf('function ' + name + '(');
  return start < 0 ? '' : source.slice(start, source.indexOf('\n}', start));
};

const makeElement = id => {
  const attributes = new Map();
  const classes = new Set();
  const listeners = new Map();
  const element = {
    id,
    value: '',
    textContent: '',
    hidden: true,
    children: [],
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null; },
    removeAttribute(name) { attributes.delete(name); },
    classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) },
    addEventListener(type, handler) { listeners.set(type, handler); },
    fire(type) { const handler = listeners.get(type); if (handler) handler({ type }); },
    appendChild(child) { element.children.push(child); return child; },
    replaceChildren(...children) { element.children = children; },
  };
  return element;
};

const buildKit = () => {
  const elements = new Map(['nameInput', 'nameCount', 'nameError'].map(id => [id, makeElement(id)]));
  const document = {
    getElementById: id => elements.get(id) || null,
    createElement: tag => makeElement(tag),
    createElementNS: (namespace, tag) => makeElement(tag),
  };
  const context = { document, Event: class { constructor(type) { this.type = type; } }, t: key => 'text:' + key, module: { exports: {} } };
  vm.createContext(context);
  vm.runInContext(kitSource, context);
  return { kit: context.module.exports, elements };
};

console.log('1) name rules');
{
  const { kit } = buildKit();
  ok(kit.PLAYER_NAME_MAX === 14, 'PLAYER_NAME_MAX is 14');
  const empty = kit.validatePlayerName('');
  ok(empty.ok === false && empty.name === '' && empty.errorKey === 'name.required', 'empty name is rejected with name.required');
  const blanks = kit.validatePlayerName('   ');
  ok(blanks.ok === false && blanks.errorKey === 'name.required', 'blanks-only name is rejected');
  const padded = kit.validatePlayerName('  Ada ');
  ok(padded.ok === true && padded.name === 'Ada' && padded.errorKey === null, 'name is trimmed');
  ok(kit.validatePlayerName('A'.repeat(20)).name.length === 14, 'a 20-char name is cut to 14');
  ok(kit.validatePlayerName('Ada Lovelace  Byron').name === 'Ada Lovelace', 'a cut name has no trailing blank');
  ok(kit.nameCounterText('Ada') === '3/14', 'counter reads 3/14');
  ok(kit.nameCounterText('') === '0/14', 'counter reads 0/14 when empty');
}

console.log('2) name field error state');
{
  const { kit, elements } = buildKit();
  const input = elements.get('nameInput'), count = elements.get('nameCount'), error = elements.get('nameError');
  kit.bindNameField('nameInput', 'nameCount', 'nameError');
  kit.showNameError('nameInput', 'nameError', 'name.required');
  ok(input.getAttribute('aria-invalid') === 'true' && input.classList.contains('invalid'), 'error marks the input invalid');
  ok(error.hidden === false && error.children.length === 2, 'error message is shown with an icon');
  ok(error.children[1].textContent === 'text:name.required' && error.children[1].getAttribute('data-i18n') === 'name.required', 'error text comes from t(key) and follows language changes');
  input.value = 'Ada';
  input.fire('input');
  ok(count.textContent === '3/14', 'typing updates the counter');
  ok(input.getAttribute('aria-invalid') === null && !input.classList.contains('invalid') && error.hidden === true, 'typing clears the error');
}

console.log('3) first-run markup');
{
  ok(!html.includes('id="langPanel"'), 'no #langPanel in index.html');
  const panelsDeclaration = uiSource.slice(uiSource.indexOf('const PANELS'), uiSource.indexOf('];', uiSource.indexOf('const PANELS')));
  ok(panelsDeclaration.includes("'namePanel'") && !panelsDeclaration.includes("'langPanel'"), 'PANELS has namePanel and no langPanel');
  const nameStart = html.indexOf('<div id="namePanel"');
  const nameMarkup = html.slice(nameStart, html.indexOf('<div id="menuPanel"', nameStart));
  ok(nameStart > 0 && nameMarkup.length > 0, '#namePanel exists before #menuPanel');
  ok(inOrder(nameMarkup, ['id="nameLangBtn"', 'id="nameInput"', 'id="nameCount"', 'id="nameError"', 'id="nameOk"']), 'language toggle, input, counter, error, Inizia in order');
  ok(/<input id="nameInput"[^>]*maxlength="14"/.test(nameMarkup), 'nameInput has maxlength 14');
  ok(/<button id="nameLangBtn"[^>]*aria-haspopup="menu"/.test(nameMarkup), 'language toggle announces a menu');
  ok((nameMarkup.match(/<button[^>]*data-lang="(it|en)"/g) || []).length === 2, 'language menu has two data-lang items');
  ok(/<button id="nameOk"[^>]*class="btn-gold"/.test(nameMarkup) && nameMarkup.includes('data-i18n="name.start"'), 'Inizia is the gold button');
  ok(nameMarkup.includes('data-i18n="name.hint"') && nameMarkup.includes('data-i18n="name.langNote"'), 'hint and language note are present');
  ok(!nameMarkup.includes('placeholder='), 'no placeholder swap on the name field');
}

console.log('4) first-run copy');
{
  ok(i18nSource.includes(`'name.required': 'Serve un nome',`), 'it name.required has no exclamation mark');
  ok(i18nSource.includes(`'name.required': 'A name is required',`), 'en name.required has no exclamation mark');
  ok(i18nSource.includes(`'name.title': 'Come ti chiami?'`) && i18nSource.includes(`'name.start': 'Inizia'`), 'it title and CTA match the mockup');
  ok(i18nSource.includes(`'name.hint': 'Compare nella Hall of Fame e nelle partite online'`), 'it hint matches the mockup');
  ok(i18nSource.includes(`'name.langNote': 'Puoi cambiarla in Impostazioni'`) && i18nSource.includes(`'name.langBrowser': 'Lingua del browser'`), 'it language menu copy matches the mockup');
}

console.log('5) first-run wiring');
{
  ok(!uiSource.includes("showPanel('langPanel')"), 'ui-*.js never shows langPanel');
  ok(!/langChosen\(\)/.test(uiSource), 'boot does not branch on langChosen()');
  const bootStart = uiSource.indexOf('const _loadIntent');
  ok(/else \{ showPanel\('namePanel'\)/.test(uiSource.slice(bootStart)), 'boot without a stored name shows namePanel');
  ok(/#nameLangMenu button\[data-lang\]'\)\) \w+\.addEventListener\('click', \(\) => chooseLang\(\w+\.dataset\.lang\)\)/.test(uiSource), 'data-lang items call chooseLang');
  ok(functionBody(uiSource, 'chooseLang').includes('setLang('), 'chooseLang saves the language through setLang');
  const confirmBody = functionBody(uiSource, 'confirmName');
  ok(confirmBody.includes('validatePlayerName(') && confirmBody.includes("showNameError('nameInput', 'nameError'"), 'confirmName validates and shows the inline error');
  ok(!confirmBody.includes('placeholder'), 'confirmName no longer swaps the placeholder');
  ok(/nameInput\.addEventListener\('keydown', e => \{ if \(e\.key === 'Enter'\) confirmName\(\); \}\)/.test(uiSource), 'Enter still submits the name');
  ok(uiSource.includes("bindNameField('nameInput', 'nameCount', 'nameError')"), 'name field counter is bound');
}

console.log('6) language toggle persists the choice');
{
  const storage = new Map();
  const context = {
    localStorage: { getItem: key => storage.has(key) ? storage.get(key) : null, setItem: (key, value) => storage.set(key, String(value)) },
    navigator: { language: 'it-IT' },
  };
  vm.createContext(context);
  vm.runInContext(i18nSource + '\n;globalThis.i18nApi = { langChosen, setLang, currentLang: () => LANG };', context);
  ok(context.i18nApi.langChosen() === false && context.i18nApi.currentLang() === 'it', 'first run follows the browser language and has no saved choice');
  context.i18nApi.setLang('en');
  ok(context.i18nApi.langChosen() === true && storage.get('vibeCity.lang') === '"en"', 'langChosen() is true after the toggle and the choice is stored');
}

console.log('7) rename from the home');
{
  const menuStart = html.indexOf('<div id="menuPanel"');
  const whoLine = html.slice(html.indexOf('<div class="who"', menuStart), html.indexOf('<button id="profileBtn"', menuStart));
  ok(/<button id="renameBtn"[^>]*data-i18n-aria="menu\.rename"/.test(whoLine) && whoLine.indexOf('id="menuName"') < whoLine.indexOf('id="renameBtn"'), '#renameBtn follows #menuName with its aria-label from menu.rename');
  ok(!/data-i18n-html="menu\.playingAs"[^>]*>[^]*id="renameBtn"[^]*<\/span>/.test(whoLine) && whoLine.includes('<span data-i18n-html="menu.playingAs">'), 'the pencil sits outside the translated playing-as text');
  ok(whoLine.includes('#ph-pencil-simple'), 'the pencil icon comes from the sprite');
  const startOpen = html.indexOf('<div id="start">');
  const sheetStart = html.indexOf('<div id="renameSheet"');
  const startChildren = html.slice(startOpen + '<div id="start">'.length, sheetStart);
  ok(sheetStart > startOpen && (startChildren.match(/<div\b/g) || []).length === (startChildren.match(/<\/div>/g) || []).length, '#renameSheet is a direct child of #start');
  const sheetTag = html.slice(sheetStart, html.indexOf('>', sheetStart));
  ok(sheetTag.includes('role="dialog"') && sheetTag.includes('aria-modal="true"') && sheetTag.includes('aria-labelledby="renameTitle"'), '#renameSheet is a labelled modal dialog');
  const sheetMarkup = html.slice(sheetStart, html.indexOf('id="renameSave"', sheetStart) + 200);
  ok(['id="renameTitle"', 'id="renameInput"', 'id="renameCount"', 'id="renameError"', 'id="renameCancel"', 'id="renameSave"'].every(id => sheetMarkup.includes(id)), 'sheet has title, input, counter, error, Annulla and Salva');
  ok(/<input id="renameInput"[^>]*maxlength="14"/.test(sheetMarkup) && sheetMarkup.includes('data-i18n="rename.note"'), 'rename input caps at 14 and shows the records note');
  ok(/<button id="renameSave"[^>]*class="btn-gold"/.test(sheetMarkup), 'Salva is the gold button');
  ok(i18nSource.includes(`'rename.title': 'Cambia nome'`) && i18nSource.includes(`'rename.note': 'I record già salvati restano col nome di allora'`), 'it rename copy matches the mockup');
  ok(i18nSource.includes(`'rename.cancel': 'Annulla'`) && i18nSource.includes(`'rename.save': 'Salva'`) && i18nSource.includes(`'menu.rename': 'Cambia nome'`), 'it rename actions match the mockup');
  ok(/#start > \*:not\(#scene\)[^{]*:not\(#renameSheet\)/.test(html), 'the sheet is excluded from the relative positioning of #start children');
}

console.log('8) rename wiring');
{
  ok(uiSource.includes("onClick('renameBtn', openRenameSheet)"), 'pencil opens the sheet');
  ok(uiSource.includes("onClick('renameCancel', closeRenameSheet)"), 'Annulla closes the sheet');
  ok(uiSource.includes("onClick('renameSave', saveRename)"), 'Salva saves');
  ok(/renameSheet[^;]*addEventListener\('keydown', e => \{ if \(e\.key === 'Escape'\) closeRenameSheet\(\)/.test(uiSource), 'Escape closes the sheet');
  const openBody = functionBody(uiSource, 'openRenameSheet');
  ok(openBody.includes('playerName') && openBody.includes('.focus()'), 'opening fills the current name and focuses the input');
  ok(functionBody(uiSource, 'closeRenameSheet').includes("$('#renameBtn').focus()"), 'focus returns to the pencil on close');
  const saveBody = functionBody(uiSource, 'saveRename');
  ok(saveBody.includes('validatePlayerName(') && saveBody.includes("showNameError('renameInput', 'renameError'"), 'Salva validates and shows the inline error');
  ok(saveBody.includes('storePlayerName(') && saveBody.includes('#menuName') && saveBody.includes('closeRenameSheet()'), 'Salva stores the name like Settings, updates the home and closes');
  ok(functionBody(uiSource, 'storePlayerName').includes("store.set('name', playerName)"), 'storePlayerName is the shared save path');
  ok(functionBody(uiSource, 'applySettingsName').includes('storePlayerName(validation.name)'), 'Settings stores the name through storePlayerName');
  ok(uiSource.includes("bindNameField('renameInput', 'renameCount', 'renameError')"), 'rename counter is bound');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
