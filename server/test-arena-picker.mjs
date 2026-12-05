import vm from 'node:vm';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

const hostSource = readSource('ui/ui-host.js');
const pickerSource = readSource('arena/arena-picker.js');
const hostGoStart = hostSource.indexOf("onClick('hostGo'");
const hostGoSource = hostSource.slice(hostGoStart, hostSource.indexOf('\n});\n', hostGoStart) + 4);
const supportSource = [
  extractTopLevel(readSource('arena/arena-boot.js'), 'ARENA_ROOM_ID_PATTERN'),
  extractTopLevel(readSource('ui/public-games.js'), 'publicGameSizeKey'),
  extractTopLevel(hostSource, 'NET_ERRS'),
  extractTopLevel(hostSource, 'netErrText'),
  extractTopLevel(hostSource, 'makeSizedRoomCode'),
].join('\n');

const roma = { id: 'abc123def456', name: 'Roma <img src=x onerror=alert(1)>', size: 'G', plays: 3, created: 2 };
const milano = { id: 'zzz999yyy888', name: 'Milano', size: 'M', plays: 0, created: 1 };
const listPayload = { ok: true, arenas: [roma, milano, { id: 'BAD', name: 'Bad id', size: 'P' }, { id: '000000000000', name: 7, size: 'P' }, { id: '111111111111', name: 'Bad size', size: 'X' }, null] };

function createSegment() {
  return { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
}

function createHostPage({ apiBase = 'https://api.test', listAnswer = () => ({ ok: true, json: async () => listPayload }), fetchResult = { ok: true }, bootState = { state: 'none', id: null }, duringFetch = () => {}, enabled = true } = {}) {
  const calls = { listFetches: [], arenaFetches: [], reloads: [], pageReloads: 0, panels: [], segments: [], hostClicks: 0 };
  const storage = {};
  const sizeSegment = createSegment();
  const elements = {
    hostVisibility: { value: 'public' }, hostPass: { value: '' }, hostTitle: { value: 'Roma' }, hostMax: { value: '4' },
    hostDuration: { value: '10' }, hostSize: { value: 'P' }, hostPolice: { value: 'on' }, hostDayNight: { value: 'on' },
    hostStatus: { textContent: '' }, hostGo: { disabled: false },
    hostPanel: { hidden: false, classList: { contains: name => name === 'hidden' && elements.hostPanel.hidden } },
    hostArena: { value: '', options: [], replaceChildren(...options) { this.options = options; }, addEventListener(type, listener) { this.listeners = { [type]: listener }; } },
    hostSizeField: { dim: false, classList: { toggle: (name, on) => { elements.hostSizeField[name] = on; } }, querySelector: () => sizeSegment },
    mpHostBtn: { onclick: () => { calls.hostClicks++; calls.panels.push('hostPanel'); elements.hostStatus.textContent = ''; } },
  };
  const handlers = {};
  const context = vm.createContext({
    calls, storage, elements, handlers, sizeSegment, playerName: 'Ann', ARENA_ROOM_BOOT: bootState,
    $: selector => elements[selector.slice(1)] || null,
    t: key => key,
    onClick: (id, handler) => { handlers[id] = handler; },
    document: { createElement: tagName => ({ tagName, value: '', text: '', dataset: {} }) },
    runApiBase: () => apiBase,
    fetch: async url => { calls.listFetches.push(url); return listAnswer(); },
    store: { set: (key, value) => { storage[key] = value; } },
    setSegmentValue: (inputId, value) => { calls.segments.push(value); elements[inputId].value = value; },
    showPanel: id => { calls.panels.push(id); },
    arenaRoomFetch: async id => { calls.arenaFetches.push(id); duringFetch(elements); return fetchResult; },
    arenaRoomReload: (code, arenaId) => { calls.reloads.push({ code, arenaId }); },
    location: { reload: () => { calls.pageReloads++; } },
  });
  vm.runInContext('const ARENA_EDITOR_ENABLED = ' + enabled + ';\n' + supportSource + '\n' + pickerSource + '\n' + hostGoSource, context);
  return { context, calls, storage, elements, handlers, sizeSegment, run: expression => vm.runInContext(expression, context) };
}

console.log('1) /arenas payload');
let page = createHostPage();
const entries = page.run('arenaPickerEntries(' + JSON.stringify(listPayload) + ')');
ok(entries.length === 2 && entries[0].id === roma.id && entries[1].id === milano.id, 'keeps only entries with a valid id, a string name and a P/M/G size');
ok(page.run('arenaPickerEntries({ ok: false, arenas: [] })').length === 0 && page.run('arenaPickerEntries(null)').length === 0 && page.run('arenaPickerEntries({ ok: true })').length === 0, 'a failed or malformed answer gives no entries');

console.log('2) options');
await page.run('arenaPickerOpen()');
let options = page.elements.hostArena.options;
ok(page.calls.listFetches.join() === 'https://api.test/arenas', 'the list comes from runApiBase() + /arenas');
ok(options.length === 3 && options[0].value === '' && options[0].text === 'host.arenaRandom' && options[0].dataset.i18n === 'host.arenaRandom', 'the first option is the random city, translated');
ok(options[1].value === roma.id && options[1].text === roma.name + ' · common.sizeShortL' && options[2].text === 'Milano · common.sizeShortM', 'each arena shows its name and size');
ok(!/innerHTML|insertAdjacentHTML/.test(pickerSource) && /option\.text = text;/.test(pickerSource), 'arena names go through option.text, never innerHTML');
ok(page.elements.hostArena.value === '' && page.elements.hostSizeField.dim === false && page.calls.segments.length === 0, 'opening keeps the random city and leaves the size picker alone');

for (const [label, setup] of [
  ['offline', { apiBase: null }],
  ['network error', { listAnswer: () => { throw new Error('down'); } }],
  ['http error', { listAnswer: () => ({ ok: false, json: async () => ({}) }) }],
  ['bad json', { listAnswer: () => ({ ok: true, json: async () => { throw new Error('json'); } }) }],
]) {
  const failing = createHostPage(setup);
  await failing.run('arenaPickerOpen()');
  ok(failing.elements.hostArena.options.length === 1 && failing.elements.hostArena.options[0].value === '' && failing.elements.hostStatus.textContent === '', label + ': only the random city, no error');
}

console.log('3) picking locks the size');
page.elements.hostSize.value = 'M';
page.elements.hostArena.value = roma.id;
page.elements.hostArena.listeners.change();
ok(page.elements.hostSize.value === 'G' && page.sizeSegment.attributes['aria-disabled'] === 'true' && page.elements.hostSizeField.dim === true, 'an arena sets its size and disables the size picker');
page.elements.hostArena.value = milano.id;
page.elements.hostArena.listeners.change();
ok(page.elements.hostSize.value === 'M' && page.sizeSegment.attributes['aria-disabled'] === 'true', 'switching arena follows the new arena size');
page.elements.hostArena.value = '';
page.elements.hostArena.listeners.change();
ok(page.elements.hostSize.value === 'M' && page.calls.segments.at(-1) === 'M' && page.sizeSegment.attributes['aria-disabled'] === 'false' && page.elements.hostSizeField.dim === false, 'back to the random city restores the size picked before and unlocks it');
page.elements.hostArena.value = roma.id;
await page.run('arenaPickerOpen()');
ok(page.elements.hostArena.value === roma.id && page.elements.hostSize.value === 'G', 'reopening keeps a still listed arena');

console.log('4) hostGo on an arena');
page.elements.hostSize.value = 'P';
await page.handlers.hostGo();
ok(page.calls.arenaFetches.join() === roma.id, 'the arena definition is fetched and cached before the reload');
const intent = page.storage.hostIntent;
ok(intent && intent.code.length === 6 && intent.code[0] === 'G' && intent.arenaId === roma.id, 'the room code carries the arena size letter and hostIntent carries arenaId');
ok(page.calls.reloads.length === 1 && page.calls.reloads[0].code === intent.code && page.calls.reloads[0].arenaId === roma.id, 'reloads into #room=CODE&arena=ID');
ok(page.elements.hostStatus.textContent === 'host.creating', 'the status says the room is being created');

for (const error of ['noarena', 'arenabad']) {
  const failing = createHostPage({ fetchResult: { ok: false, error } });
  await failing.run('arenaPickerOpen()');
  failing.elements.hostArena.value = milano.id;
  failing.elements.hostArena.listeners.change();
  await failing.handlers.hostGo();
  ok(failing.elements.hostStatus.textContent === 'net.err.' + error && !('hostIntent' in failing.storage) && failing.calls.reloads.length === 0 && failing.elements.hostGo.disabled === false, error + ': the error shows in #hostStatus and the panel stays');
}

for (const [label, duringFetch] of [
  ['back pressed', elements => { elements.hostPanel.hidden = true; }],
  ['picker changed', elements => { elements.hostArena.value = ''; }],
  ['another arena picked', elements => { elements.hostArena.value = roma.id; }],
]) {
  const moved = createHostPage({ duringFetch });
  await moved.run('arenaPickerOpen()');
  moved.elements.hostArena.value = milano.id;
  moved.elements.hostArena.listeners.change();
  await moved.handlers.hostGo();
  ok(moved.calls.arenaFetches.join() === milano.id && !('hostIntent' in moved.storage) && moved.calls.reloads.length === 0 && moved.elements.hostStatus.textContent === '', label + ' during the fetch: no hostIntent, no reload');
}

console.log('5) hostGo without an arena');
const plain = createHostPage();
await plain.run('arenaPickerOpen()');
plain.elements.hostSize.value = 'M';
await plain.handlers.hostGo();
ok(plain.calls.arenaFetches.length === 0 && plain.calls.reloads.length === 1 && plain.calls.reloads[0].arenaId === null && plain.elements.hostStatus.textContent === 'host.creating', 'no fetch, and the reload goes to the plain room hash');
ok(plain.storage.hostIntent.code[0] === 'M' && !('arenaId' in plain.storage.hostIntent), 'the code follows the size picker and hostIntent has no arenaId field');
ok(/'room=' \+ code \+ \(arenaId \?/.test(readSource('arena/arena-room.js')), 'a null arena keeps the bare room hash');

console.log('6) resumed host on an arena that cannot boot');
const badBoot = createHostPage({ bootState: { state: 'bad', id: null } });
badBoot.storage.hostIntent = { code: 'GABCDE', arenaId: roma.id };
badBoot.run('arenaPickerResumeHost()');
ok(badBoot.storage.hostIntent === null && badBoot.calls.hostClicks === 1 && badBoot.elements.hostStatus.textContent === 'net.err.arenabad' && badBoot.calls.arenaFetches.length === 0, 'a bad arena shows arenabad in the host panel');
const missingBoot = createHostPage({ bootState: { state: 'missing', id: roma.id }, fetchResult: { ok: false, error: 'noarena' } });
missingBoot.run('arenaPickerResumeHost()');
ok(missingBoot.calls.panels[0] === 'hostPanel' && missingBoot.elements.hostStatus.textContent === 'host.creating', 'a missing arena waits in the host panel');
await settle();
ok(missingBoot.calls.arenaFetches.join() === roma.id && missingBoot.storage.hostIntent === null && missingBoot.elements.hostStatus.textContent === 'net.err.noarena' && missingBoot.calls.pageReloads === 0, 'a failed fetch shows noarena in the host panel');
const fetchedBoot = createHostPage({ bootState: { state: 'missing', id: roma.id } });
fetchedBoot.storage.hostIntent = { code: 'GABCDE', arenaId: roma.id };
fetchedBoot.run('arenaPickerResumeHost()');
await settle();
ok(fetchedBoot.calls.pageReloads === 1 && fetchedBoot.storage.hostIntent.code === 'GABCDE', 'a fetched arena reloads and keeps the host intent');

console.log('7) wiring');
const startupSource = readSource('ui/ui-startup.js');
ok(/^const _hostIntentHere = !!_hostIntent && ROOM_FROM_URL === _hostIntent\.code;\nif \(\(ARENA_ROOM_BOOT\.state === 'missing' \|\| ARENA_ROOM_BOOT\.state === 'bad'\) && _hostIntentHere\) arenaPickerResumeHost\(\);\n/m.test(startupSource), 'a pending host intent resolves its arena in the host panel, not the join panel');
ok(/else if \(_hostIntentHere && \(_hostIntent\.arenaId \|\| null\) !== ACTIVE_ARENA_ID\) arenaRoomReload\(_hostIntent\.code, _hostIntent\.arenaId \|\| null\);\nelse if \(_hostIntentHere\) \{/.test(startupSource), 'a host intent on another arena reloads into it before creating');
ok(/netStartHost\(_hostIntent\.pass, [^\n]*err => \{\n\s*if \(err\) \{ arenaPickerHostFailed\(err\); return; \}/.test(startupSource), 'a failed host start goes back to a repopulated host panel');
ok(/onClick\('mpHostBtn'[\s\S]*?arenaPickerOpen\(\);[\s\S]*?\}\);/.test(hostSource), 'opening the host panel loads the arena list');
const html = readSource('../index.html');
const hostMarkup = html.slice(html.indexOf('<div id="hostPanel"'), html.indexOf('<div id="queuePanel"'));
ok(/<select id="hostArena" class="txt"><option value="" data-i18n="host\.arenaRandom">/.test(hostMarkup) && hostMarkup.includes('data-i18n="host.arena"'), 'the host panel has the arena select with the random city default');
ok(hostMarkup.indexOf('id="hostArena"') < hostMarkup.indexOf('id="hostSizeField"') && hostMarkup.indexOf('id="hostSizeField"') < hostMarkup.indexOf('data-input="hostSize"'), 'the arena select sits right above the size picker');
ok(html.indexOf('js/arena/arena-room.js') < html.indexOf('js/arena/arena-picker.js') && html.indexOf('js/arena/arena-picker.js') < html.indexOf('js/ui/ui-startup.js'), 'arena-picker.js loads between arena-room.js and ui-startup.js');
ok(hostSource.split('\n').length - 1 <= 180 && pickerSource.split('\n').length - 1 <= 180, 'ui-host.js and arena-picker.js stay within 180 lines');

console.log('8) strings');
const STR = new Function('localStorage', 'navigator', 'document', readSource('core/i18n.js') + '\n;return STR;')({ getItem: () => null, setItem() {} }, { language: 'it' }, undefined);
for (const key of ['host.arena', 'host.arenaRandom']) {
  ok(typeof STR.en[key] === 'string' && typeof STR.it[key] === 'string', key + ' exists in EN and IT');
  ok(!/\bturn[oi]\b/i.test(STR.it[key]), key + ' IT text avoids turno/turni');
}
ok(STR.en['host.arenaRandom'] === 'Random city' && STR.it['host.arenaRandom'] === 'Città casuale', 'the default option reads Random city / Città casuale');

console.log('9) arena editor feature flag');
const flagSource = readSource('arena/arena-editor-flag.js');
ok(/^const ARENA_EDITOR_ENABLED = false;$/m.test(flagSource), 'the arena editor ships disabled');
const hiddenOnLoad = (source) => {
  const entryPoints = { mpArenaEditBtn: { hidden: null, classList: { toggle(name, on) { entryPoints.mpArenaEditBtn.hidden = on; } } }, hostArenaField: { hidden: null, classList: { toggle(name, on) { entryPoints.hostArenaField.hidden = on; } } } };
  vm.runInContext(source, vm.createContext({ $: selector => entryPoints[selector.slice(1)] || null }));
  return [entryPoints.mpArenaEditBtn.hidden, entryPoints.hostArenaField.hidden];
};
ok(hiddenOnLoad(flagSource).join() === 'true,true', 'flag off hides the Arenas card and the host arena field');
ok(hiddenOnLoad(flagSource.replace('= false;', '= true;')).join() === 'false,false', 'flag on shows both entry points');
const lonelyPage = vm.createContext({ $: () => null });
ok(vm.runInContext(flagSource, lonelyPage) === undefined, 'the flag file tolerates a page without the entry points');

const disabledPage = createHostPage({ enabled: false });
await disabledPage.run('arenaPickerOpen()');
ok(disabledPage.calls.listFetches.length === 0, 'flag off: arenaPickerOpen does not fetch /arenas');
disabledPage.elements.hostArena.value = roma.id;
ok(disabledPage.run('arenaPickerSelected()') === null, 'flag off: arenaPickerSelected returns null');
await disabledPage.handlers.hostGo();
const disabledIntent = disabledPage.storage.hostIntent;
ok(disabledPage.calls.arenaFetches.length === 0 && disabledIntent && !disabledIntent.arenaId && disabledPage.calls.reloads[0].arenaId === null, 'flag off: hostGo creates a room without an arena');
ok(disabledPage.elements.hostSizeField.dim === false, 'flag off: the size picker stays enabled');

const flagHtmlIndex = html.indexOf('js/arena/arena-editor-flag.js');
ok(html.includes('id="hostArenaField"') && html.includes('id="mpArenaEditBtn"'), 'index.html keeps the arena card and the host arena field, tagged for the flag');
ok(flagHtmlIndex > 0 && flagHtmlIndex < html.indexOf('js/arena/arena-picker.js') && flagHtmlIndex < html.indexOf('js/arena/arena-editor-controls.js'), 'the flag file loads before the picker and the editor controls');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
