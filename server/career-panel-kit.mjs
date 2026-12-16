import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';

const { JS_DIR } = runtime;
export const source = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
export const plain = value => JSON.parse(JSON.stringify(value));

const LOAD_ORDER = [
  'core/i18n.js', 'challenges/challenge-def.js', 'ui/rank.js', 'missions/career.js', 'missions/career-rewards.js',
  'missions/career-record.js', 'missions/career-record-run.js', 'missions/career-goals-pool.js', 'missions/career-goals.js',
  'ui/career-toast.js', 'missions/career-streak.js', 'missions/career-goals-run.js', 'achievements/achievements-freight-rules.js', 'achievements/achievements-rules.js', 'achievements/achievements.js',
  'achievements/achievements-panel.js', 'missions/career-look.js', 'ui/career-panel-model.js', 'ui/career-panel-dot.js',
  'ui/career-panel-view.js', 'ui/career-panel-wardrobe.js', 'ui/career-panel.js',
];
const SHIRT_COLOURS = source('net/net-connect.js').match(/const NET_SHIRTS = \[([^\]]*)\]/)[1].match(/#[0-9a-fA-F]{6}/g);

function makeNode(tag) {
  const classes = new Set();
  return {
    tag, children: [], attributes: {}, style: {}, title: '', ownText: '', value: '', id: '',
    get className() { return [...classes].join(' '); },
    set className(value) { classes.clear(); for (const name of String(value).split(/\s+/).filter(Boolean)) classes.add(name); },
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
      toggle(name, force) { const on = force === undefined ? !classes.has(name) : force; if (on) classes.add(name); else classes.delete(name); return on; },
    },
    get textContent() { return this.ownText + this.children.map(child => child.textContent).join(''); },
    set textContent(value) { this.ownText = String(value); this.children = []; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.ownText = ''; this.children = nodes; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    removeAttribute(name) { delete this.attributes[name]; },
    findAll(className) {
      const own = this.className.split(' ').includes(className) ? [this] : [];
      return own.concat(...this.children.map(child => child.findAll(className)));
    },
  };
}

export function createHarness({ lang = 'en', now = Date.UTC(2026, 11, 5, 10), storeData = {} } = {}) {
  const clock = { now };
  class ClockDate extends Date { static now() { return clock.now; } }
  const calls = { shown: [], timers: [], cleared: [], keysPrevented: 0, achRendered: 0 };
  const elements = {};
  for (const id of ['careerContent', 'careerPanel', 'menuRank', 'profileBtn', 'careerBack']) elements[id] = makeNode('div');
  elements.careerPanel.classList.add('hidden');
  const sandbox = {
    Object, Array, Math, Number, JSON, String, Boolean, Set, Date: ClockDate, console,
    document: { createElement: makeNode, getElementById: id => elements[id] || null },
    $: selector => elements[selector.slice(1)] || null,
    localStorage: { getItem: () => JSON.stringify(lang), setItem() {} },
    navigator: { language: lang },
    setTimeout: () => 0,
    setInterval: (fn, ms) => { calls.timers.push({ fn, ms, id: calls.timers.length + 1 }); return calls.timers.length; },
    clearInterval: id => calls.cleared.push(id),
    showPanel: id => { calls.shown.push(id); elements.careerPanel.classList.toggle('hidden', id !== 'careerPanel'); },
    openProfileHub: () => { calls.shown.push('profileHubPanel'); elements.careerPanel.classList.add('hidden'); },
    achRenderPanel: () => { calls.achRendered++; },
    onClick: (id, handler) => { elements[id].onclick = handler; },
    toast() {}, sfx: { coin() {} }, renderRunXp() {},
  };
  const context = vm.createContext(sandbox);
  const run = code => vm.runInContext(code, context);
  context.__storeData = storeData;
  context.__shirts = SHIRT_COLOURS;
  run(`
    var store = {
      get(key, fallback) { return Object.prototype.hasOwnProperty.call(__storeData, key) ? JSON.parse(__storeData[key]) : fallback; },
      set(key, value) { __storeData[key] = JSON.stringify(value); },
    };
    var NET_SHIRTS = __shirts;
    var gameEvents = { on() {} };
    var achProgress = { v: 1, unlocked: {}, counters: {}, sets: {} };
    var player = { shirt: '#e0533a' };
    var netActive = () => false;
  `);
  for (const file of LOAD_ORDER) vm.runInContext(source(file), context, { filename: file });
  run(`var setLookCalls = []; var realSetLook = setLook; setLook = look => { setLookCalls.push(look); return realSetLook(look); };`);
  return {
    run, calls, elements, storeData, clock, context,
    seed: (key, value) => { storeData[key] = JSON.stringify(value); },
    stored: key => (storeData[key] === undefined ? undefined : JSON.parse(storeData[key])),
    open: () => run('openCareerPanel()'),
    content: () => elements.careerContent,
    swatches: () => elements.careerContent.findAll('cp-swatch'),
  };
}
