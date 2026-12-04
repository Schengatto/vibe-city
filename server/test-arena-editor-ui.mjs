import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readUiSource } from './render-test-kit.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readRoot = name => fs.readFileSync(path.join(rootDir, name), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const settle = () => new Promise(resolve => setImmediate(resolve));

const EDITOR_FILES = ['arena/arena-editor-state.js', 'arena/arena-editor-errors.js', 'arena/arena-editor-hit.js', 'arena/arena-editor-draw.js',
  'arena/arena-editor-session.js', 'arena/arena-editor-input.js', 'arena/arena-editor-controls.js', 'arena/arena-editor-ui.js'];

const drawingContext = () => new Proxy({}, {
  get: (target, key) => key in target ? target[key]
    : key === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {},
  set: (target, key, value) => { target[key] = value; return true; },
});

function makeElement(tag = 'div') {
  const element = {
    tagName: tag, children: [], listeners: {}, attributes: {}, dataset: {}, style: {}, classes: new Set(),
    hidden: false, disabled: false, textContent: '', value: '', clientWidth: 368, clientHeight: 368, width: 0, height: 0,
    appendChild(child) { element.children.push(child); return child; },
    replaceChildren(...children) { element.children = children; },
    setAttribute(key, value) { element.attributes[key] = String(value); },
    getAttribute(key) { return key in element.attributes ? element.attributes[key] : null; },
    addEventListener(type, handler) { (element.listeners[type] ||= []).push(handler); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: element.clientWidth, height: element.clientHeight }),
    getContext: () => drawingContext(),
    querySelectorAll: () => [],
  };
  element.classList = {
    add: name => element.classes.add(name),
    remove: name => element.classes.delete(name),
    toggle: (name, on) => ((on === undefined ? !element.classes.has(name) : on) ? element.classes.add(name) : element.classes.delete(name)),
    contains: name => element.classes.has(name),
  };
  return element;
}

const pointerEvent = (x, y) => ({ clientX: x, clientY: y, button: 0, preventDefault() {}, stopPropagation() {} });

function latticePayload() {
  const nx = 8, ny = 8, nodes = [], edges = [];
  for (let row = 0; row < ny; row++) for (let column = 0; column < nx; column++) nodes.push([8 + 24 * column, 8 + 24 * row, true]);
  nodes.push([0, 92, true], [184, 92, true]);
  for (let node = 0; node < nx * ny; node++) {
    if (node % nx < nx - 1) edges.push([node, node + 1]);
    if (node + nx < nx * ny) edges.push([node, node + nx]);
  }
  return { w: 184, h: 184, grid: new Uint8Array(184 * 184), nodes, edges, districts: [], cols: 14, rows: 14, landmarks: [], errors: [] };
}

function createEditor({ storedDraft = null, publishAnswer = () => new Promise(() => {}) } = {}) {
  const storage = new Map(storedDraft ? [['arenaDraft', storedDraft]] : []);
  const elements = new Map();
  const $ = selector => { if (!elements.has(selector)) elements.set(selector, makeElement()); return elements.get(selector); };
  const windowListeners = {};
  const timers = new Map();
  let timerId = 0;
  const calls = { panels: [], previews: [], publishes: [] };
  const context = vm.createContext({
    $,
    document: { createElement: makeElement },
    onClick: (id, handler) => { $('#' + id).onclick = handler; },
    showPanel: id => calls.panels.push(id),
    t: (key, params) => '<' + key + (params && params.id ? ':' + params.id : '') + '>',
    confirm: () => true,
    store: { get: (key, fallback) => storage.has(key) ? storage.get(key) : fallback, set: (key, value) => storage.set(key, value) },
    setTimeout: (handler, delay) => { timers.set(++timerId, { handler, delay }); return timerId; },
    clearTimeout: id => timers.delete(id),
    addEventListener: (type, handler) => { (windowListeners[type] ||= []).push(handler); },
    devicePixelRatio: 1,
    arenaPreviewRequest: def => new Promise((resolve, reject) => calls.previews.push({ def: JSON.parse(JSON.stringify(def)), resolve, reject })),
    arenaPublishSend: def => { calls.publishes.push(def); return publishAnswer(def); },
  });
  for (const file of ['arena/arena-def.js', 'arena/arena-rules.js', ...EDITOR_FILES]) vm.runInContext(readRoot('js/' + file), context, { filename: file });
  const flushTimers = () => { const pending = [...timers.values()]; timers.clear(); for (const timer of pending) timer.handler(); };
  const resolvePreview = async (payload = latticePayload()) => { calls.previews[calls.previews.length - 1].resolve(payload); await settle(); };
  const tap = (x, y) => {
    for (const handler of $('#arenaEditorCanvas').listeners.mousedown || []) handler(pointerEvent(x, y));
    for (const handler of windowListeners.mouseup || []) handler(pointerEvent(x, y));
  };
  const typeName = name => { $('#arenaEditorName').value = name; $('#arenaEditorName').oninput(); };
  const errorTexts = () => $('#arenaEditorErrors').children.map(item => item.children[0].textContent);
  const def = () => JSON.parse(JSON.stringify(vm.runInContext('arenaEditorSession.history.present', context)));
  return { $, storage, calls, flushTimers, resolvePreview, tap, typeName, errorTexts, def, timers };
}

console.log('opening');
{
  const editor = createEditor();
  editor.$('#mpArenaEditBtn').onclick();
  const requested = editor.calls.previews[0];
  ok(editor.calls.panels.includes('arenaEditorPanel') && editor.calls.previews.length === 1 && requested.def.size === 'P'
    && /^[A-Z0-9]{4,12}$/.test(requested.def.seed) && same(requested.def.edits, { roads: [], blocks: [], landmarks: [] }),
  'open with no draft creates P draft and requests preview');
}

console.log('editing');
{
  const editor = createEditor();
  editor.$('#mpArenaEditBtn').onclick();
  await editor.resolvePreview();
  const before = editor.def();
  editor.tap(88, 64);
  const stored = JSON.parse(editor.storage.get('arenaDraft'));
  ok(same(editor.def().edits.roads, [[9, 10, 0]]) && same(stored.edits.roads, [[9, 10, 0]]), 'tap with road tool on interior edge adds override and saves draft');
  ok([...editor.timers.values()].some(timer => timer.delay === 400), 'an edit schedules the preview after 400 ms');
  editor.tap(88, 64);
  ok(same(editor.def().edits.roads, [[9, 10, 1]]), 'a second tap on the same edge turns the override back on');
  editor.tap(2, 2);
  ok(editor.def().edits.roads.length === 1, 'a tap on a locked ring edge changes nothing');
  editor.$('#arenaEditorUndo').onclick();
  editor.$('#arenaEditorUndo').onclick();
  ok(same(editor.def(), before) && same(JSON.parse(editor.storage.get('arenaDraft')).edits, before.edits), 'undo button restores previous def');
  editor.$('#arenaEditorToolBlock').onclick();
  editor.$('#arenaEditorBlockKind').value = 'park';
  editor.$('#arenaEditorBlockKind').onchange();
  editor.tap(60, 60);
  ok(same(editor.def().edits.blocks, [[2, 2, 'park']]), 'block tool sets the chosen kind on the tapped cell');
  editor.$('#arenaEditorToolErase').onclick();
  editor.tap(60, 60);
  ok(editor.def().edits.blocks.length === 0, 'erase removes the block edit under the tap');
}

console.log('publish gating');
{
  const editor = createEditor();
  editor.$('#mpArenaEditBtn').onclick();
  editor.typeName('Rocca');
  const publish = editor.$('#arenaEditorPublish');
  ok(publish.disabled, 'publish disabled while the opening preview is pending');
  await editor.resolvePreview();
  ok(!publish.disabled, 'publish enabled once the preview is ready with a valid name');
  editor.tap(88, 64);
  ok(publish.disabled, 'publish disabled while preview pending');
  editor.flushTimers();
  ok(editor.calls.previews.length === 2 && same(editor.calls.previews[1].def.edits.roads, [[9, 10, 0]]), 'the debounced preview sends the edited def');
  await editor.resolvePreview({ ...latticePayload(), errors: [{ code: 'roads-disconnected', at: 9 }] });
  ok(publish.disabled && editor.errorTexts().includes('<arenaerr.roads_disconnected>'), 'a city error is listed and keeps publish disabled');
  editor.typeName('');
  ok(publish.disabled && !editor.errorTexts().includes('<arenaerr.bad_name>'), 'empty name disables publish without listing bad-name');
}
{
  const editor = createEditor();
  editor.$('#mpArenaEditBtn').onclick();
  await editor.resolvePreview();
  ok(editor.$('#arenaEditorPublish').disabled, 'publish disabled with empty name');
}
{
  const storedDraft = JSON.stringify({ v: 1, name: 'Rocca', size: 'P', seed: 'ab', edits: { roads: [], blocks: [], landmarks: [] } });
  const editor = createEditor({ storedDraft });
  editor.$('#mpArenaEditBtn').onclick();
  ok(editor.def().seed === 'ab' && editor.$('#arenaEditorPublish').disabled && editor.errorTexts().includes('<arenaerr.bad_seed>'), 'publish disabled with static errors');
  ok(editor.calls.previews.length === 0 && editor.$('#arenaEditorStatus').textContent !== '<arenaedit.previewPending>', 'a def with static errors requests no preview');
}

console.log('preview with unnamed drafts');
{
  const editor = createEditor();
  editor.$('#mpArenaEditBtn').onclick();
  await editor.resolvePreview();
  editor.tap(88, 64);
  editor.flushTimers();
  const sent = editor.calls.previews[1].def, present = editor.def();
  ok(present.name === '' && sent.name.trim().length > 0 && sent.size === present.size && sent.seed === present.seed && same(sent.edits, present.edits),
    'an empty name still previews the edits with a placeholder name');
}
{
  const editor = createEditor();
  editor.$('#mpArenaEditBtn').onclick();
  await editor.resolvePreview();
  editor.$('#arenaEditorSizeG').onclick();
  const sent = editor.calls.previews[1].def;
  ok(sent.size === 'G' && sent.name.trim().length > 0, 'a size change previews the new size');
  await editor.resolvePreview();
  editor.tap(88, 64);
  ok(editor.def().edits.roads.length === 0, 'taps are ignored while the payload size differs from the draft size');
}
{
  const editor = createEditor();
  editor.$('#mpArenaEditBtn').onclick();
  editor.typeName('Rocca');
  await editor.resolvePreview();
  const publish = editor.$('#arenaEditorPublish');
  editor.tap(88, 64);
  editor.flushTimers();
  editor.tap(88, 64);
  editor.flushTimers();
  editor.calls.previews[1].resolve(latticePayload());
  await settle();
  ok(publish.disabled && editor.$('#arenaEditorStatus').textContent === '<arenaedit.previewPending>', 'a payload for older edits keeps the state pending');
  await editor.resolvePreview();
  const previewCount = editor.calls.previews.length;
  editor.typeName('Rocca nuova');
  ok(!publish.disabled && editor.calls.previews.length === previewCount && editor.timers.size === 0, 'a rename keeps the ready preview and requests none');
}
{
  const editor = createEditor();
  editor.$('#mpArenaEditBtn').onclick();
  const duplicated = { code: 'landmark-no-room', at: ['edits', 'landmarks', 0] };
  await editor.resolvePreview({ ...latticePayload(), errors: [duplicated, { ...duplicated }] });
  ok(editor.errorTexts().filter(text => text === '<arenaerr.landmark_no_room>').length === 1, 'the error list shows each code and position once');
}

console.log('publishing');
{
  const editor = createEditor({ publishAnswer: () => Promise.resolve({ ok: false, error: 'invalid_arena', errors: [{ code: 'roads-disconnected', at: 9 }] }) });
  editor.$('#mpArenaEditBtn').onclick();
  editor.typeName('Rocca');
  await editor.resolvePreview();
  editor.$('#arenaEditorPublish').onclick();
  await settle();
  ok(editor.errorTexts().includes('<arenaerr.roads_disconnected>') && editor.$('#arenaEditorStatus').textContent === '<arenaerr.invalid_arena>', '422 result fills error list');
  editor.typeName('Rocca nuova');
  ok(editor.$('#arenaEditorStatus').textContent !== '<arenaerr.invalid_arena>' && !editor.errorTexts().length, 'a rename clears the publish status and server errors');
}
{
  let answer;
  const editor = createEditor({ publishAnswer: () => new Promise(resolve => { answer = resolve; }) });
  editor.$('#mpArenaEditBtn').onclick();
  editor.typeName('Rocca');
  await editor.resolvePreview();
  editor.$('#arenaEditorPublish').onclick();
  editor.tap(88, 64);
  answer({ ok: false, error: 'invalid_arena', errors: [{ code: 'roads-disconnected', at: 9 }] });
  await settle();
  ok(!editor.errorTexts().includes('<arenaerr.roads_disconnected>') && editor.$('#arenaEditorStatus').textContent !== '<arenaerr.invalid_arena>',
    'a publish result for an older def is ignored');
}
{
  const editor = createEditor();
  editor.$('#mpArenaEditBtn').onclick();
  editor.typeName('Rocca');
  await editor.resolvePreview();
  editor.$('#arenaEditorPublish').onclick();
  editor.$('#arenaEditorPublish').onclick();
  ok(editor.calls.publishes.length === 1 && editor.$('#arenaEditorPublish').disabled, 'double click publish calls arenaPublishSend once');
}
{
  const answers = [{ ok: true, id: 'AB12CD', existing: false }, { ok: true, id: 'AB12CD', existing: true }, { ok: false, error: 'rate_limited' }];
  const editor = createEditor({ publishAnswer: () => Promise.resolve(answers.shift()) });
  editor.$('#mpArenaEditBtn').onclick();
  editor.typeName('Rocca');
  await editor.resolvePreview();
  const statuses = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    editor.$('#arenaEditorPublish').onclick();
    await settle();
    statuses.push(editor.$('#arenaEditorStatus').textContent);
  }
  ok(same(statuses, ['<arenaedit.published:AB12CD>', '<arenaedit.alreadyPublished:AB12CD>', '<arenaerr.rate_limited>']), 'publish shows the id, the existing id, or the server refusal');
}

console.log('index.html and sources');
{
  const html = readRoot('index.html');
  const uiSource = readUiSource();
  const mpMarkup = html.slice(html.indexOf('<div id="mpPanel"'), html.indexOf('<div id="publicPanel"'));
  const at = id => mpMarkup.indexOf('id="' + id + '"');
  ok(at('mpHostBtn') > 0 && at('mpHostBtn') < at('mpArenaEditBtn') && at('mpArenaEditBtn') < at('mpJoinCode'), '#mpArenaEditBtn sits between #mpHostBtn and #mpJoinCode');
  ok(/PANELS = \[[^\]]*'arenaEditorPanel'/.test(uiSource) && /<div id="arenaEditorPanel" class="menu-screen hidden">/.test(html), 'arenaEditorPanel is a menu screen in PANELS');
  const scripts = [...html.matchAll(/<script src="js\/([\w/-]+\.js)"><\/script>/g)].map(match => match[1]);
  const stated = ['ui/ui-startup.js', 'arena/arena-editor-state.js', 'arena/arena-editor-errors.js', 'arena/arena-editor-hit.js', 'arena/arena-preview.js', 'arena/arena-publish.js', 'arena/arena-editor-draw.js'];
  const statedInPlace = stated.every((name, index) => scripts[scripts.indexOf('ui/ui-startup.js') + index] === name);
  const helpers = ['arena/arena-editor-session.js', 'arena/arena-editor-input.js', 'arena/arena-editor-controls.js'];
  ok(statedInPlace && helpers.every(name => scripts.indexOf(name) > scripts.indexOf('arena/arena-editor-draw.js') && scripts.indexOf(name) < scripts.indexOf('arena/arena-editor-ui.js')),
    'the new script tags come after js/ui/ui-startup.js in the stated order');
  const panelMarkup = html.slice(html.indexOf('<div id="arenaEditorPanel"'), html.indexOf('<div id="settingsPanel"'));
  ok(new RegExp('id="arenaEditorName"[^>]*maxlength="32"').test(panelMarkup) && /const ARENA_NAME_MAX = 32;/.test(readRoot('js/arena/arena-def.js')), 'name input maxlength matches ARENA_NAME_MAX');
  ok(['arenaEditorCanvas', 'arenaEditorErrors', 'arenaEditorPublish', 'arenaEditorUndo', 'arenaEditorZoomIn', 'arenaEditorZoomOut', 'arenaEditorReseed',
    'arenaEditorBlockKind', 'arenaEditorLandmarkType', 'arenaEditorBack'].every(id => panelMarkup.includes('id="' + id + '"')), 'the panel holds canvas, tools, errors, name and publish');
  ok(/#arenaEditorCanvas \{[^}]*touch-action:none/.test(html), 'the canvas disables browser touch gestures');
  ok(EDITOR_FILES.every(file => readRoot('js/' + file).split('\n').length <= 180), 'every editor file stays within 180 lines');
  const i18nSource = readRoot('js/core/i18n.js');
  ok(['arenaedit.hub', 'arenaedit.hubSub', 'arenaedit.published', 'arenaedit.alreadyPublished', 'arenaedit.previewFailed']
    .every(key => i18nSource.split(`'${key}':`).length === 3), 'arenaedit keys exist in both languages');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
