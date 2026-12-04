import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(rootDir, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const STRINGS = {
  'combo.label': 'COMBO', 'combo.x': 'x{n}', 'combo.max': 'MAX', 'combo.next': 'next x{n}: {jobs} to go',
  'combo.broken': 'COMBO BROKEN', 'combo.reason.down': 'down', 'combo.reason.fail': 'job failed',
};

function makeContext() {
  const context = vm.createContext({ console, STRINGS });
  vm.runInContext(`
    var matchElapsedFrames = 0;
    var playerName = 'Ada';
    var store = { data: {}, get(key, fallback) { return fallback; }, set(key, value) { this.data[key] = value; } };
    var t = (key, params) => Object.entries(params || {}).reduce((text, [name, value]) => text.split('{' + name + '}').join(value), STRINGS[key] || key);
    var LANG = 'en';
    var classes = new Set(['hidden']);
    var meter = {
      children: [], offsetWidth: 0,
      classList: { add: name => classes.add(name), remove: name => classes.delete(name), toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
      replaceChildren(...nodes) { this.children = nodes; },
    };
    var meterText = () => meter.children.map(node => node.textContent).join(' ');
    var $ = selector => selector === '#comboMeter' ? meter : null;
    var document = { createElement: () => ({ className: '', textContent: '' }) };
    var timers = [];
    var setTimeout = (callback, ms) => timers.push({ callback, ms, live: true });
    var clearTimeout = id => { if (timers[id - 1]) timers[id - 1].live = false; };
    var flushTimers = ms => timers.filter(timer => timer.live && timer.ms === ms).forEach(timer => { timer.live = false; timer.callback(); });
    var sfx = { coins: 0, coin() { this.coins++; } };
  `, context);
  for (const file of ['core/game-events.js', 'missions/job-score.js', 'runs/combo.js', 'runs/run.js', 'runs/combo-run.js', 'runs/combo-meter.js']) {
    vm.runInContext(read('js/' + file), context, { filename: file });
  }
  vm.runInContext(`
    showRunResult = () => {};
    gameEvents.enabled = true;
    var onTime = () => ({ job: runState.job, pay: 40, tip: 10, timerLeft: 300, timerTotal: 600 });
    var cleanJob = frame => { matchElapsedFrames = frame; runScoreMultiplier(onTime()); gameEvents.emit('job:complete', onTime()); };
  `, context);
  return context;
}
const evaluate = (context, source) => JSON.parse(vm.runInContext(`JSON.stringify((() => { const value = (${source}); return value === undefined ? null : value; })())`, context));
const startRunIn = (context, mode) => vm.runInContext(`
  runConfig = { mode: '${mode}', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: [] };
  startRun();
`, context);

console.log('1) comboMeterModel for every step');
{
  const context = makeContext();
  const expected = [
    [0, 1, 0, 2, 2], [1, 1, 1, 2, 1], [2, 2, 0, 2, 2], [3, 2, 1, 2, 1], [4, 3, 0, 3, 3],
    [6, 3, 2, 3, 1], [7, 4, 0, 4, 4], [10, 4, 3, 4, 1],
  ];
  for (const [streak, multiplier, pipsFilled, pipsTotal, nextIn] of expected) {
    const model = evaluate(context, `comboMeterModel({ streak: ${streak}, multiplier: comboMultiplier(${streak}) })`);
    ok(model.visible && model.label === 'x' + multiplier && model.pipsFilled === pipsFilled && model.pipsTotal === pipsTotal
      && model.nextIn === nextIn && model.nextMultiplier === multiplier + 1 && !model.max,
      `streak ${streak}: x${multiplier}, ${pipsFilled}/${pipsTotal} pips, next in ${nextIn}`);
  }
  for (const streak of [11, 15]) {
    const model = evaluate(context, `comboMeterModel({ streak: ${streak}, multiplier: comboMultiplier(${streak}) })`);
    ok(model.max && model.label === 'x5' && model.pipsTotal === 0, `streak ${streak} is MAX at x5`);
  }
  ok(evaluate(context, 'comboMeterModel(null).visible') === false, 'no combo state hides the meter');
}

console.log('2) hidden outside combo modes and after run:end');
{
  const context = makeContext();
  ok(evaluate(context, "classes.has('hidden')") && evaluate(context, 'comboCurrentModel().visible') === false, 'free play keeps the meter hidden');
  startRunIn(context, 'race');
  ok(evaluate(context, "classes.has('hidden')"), 'a race run keeps the meter hidden');
  startRunIn(context, 'shift');
  ok(!evaluate(context, "classes.has('hidden')") && evaluate(context, 'meterText()') === 'COMBO x1 ▱▱ next x2: 2 to go', 'a shift run shows COMBO x1 with two empty pips');
  vm.runInContext("gameEvents.emit('run:end', { mode: 'shift' })", context);
  ok(evaluate(context, "classes.has('hidden')"), 'run:end hides the meter');
}

console.log('3) step-up pulse, sfx and MAX');
{
  const context = makeContext();
  startRunIn(context, 'daily');
  vm.runInContext('cleanJob(10)', context);
  ok(evaluate(context, 'meterText()') === 'COMBO x1 ▰▱ next x2: 1 to go' && evaluate(context, 'sfx.coins') === 0, 'one clean job fills one pip without a step-up');
  vm.runInContext('cleanJob(20)', context);
  ok(evaluate(context, "classes.has('pulse')") && evaluate(context, 'sfx.coins') === 1, 'step-up pulses and plays the coin');
  ok(evaluate(context, "timers.some(timer => timer.ms === 300)"), 'the pulse lasts 300 ms');
  for (let frame = 30; frame <= 110; frame += 10) vm.runInContext(`cleanJob(${frame})`, context);
  ok(evaluate(context, 'meterText()') === 'COMBO x5 MAX' && evaluate(context, "classes.has('max')"), 'eleven clean jobs show MAX in gold');
}

console.log('4) break banner');
{
  const context = makeContext();
  startRunIn(context, 'shift');
  vm.runInContext('cleanJob(10); cleanJob(20); cleanJob(30)', context);
  vm.runInContext("matchElapsedFrames = 40; gameEvents.emit('player:down', {})", context);
  ok(evaluate(context, 'meterText()') === 'COMBO BROKEN · down  x2 → x1', 'banner names the reason and the lost multiplier');
  ok(evaluate(context, "classes.has('broken') && classes.has('shake')"), 'banner flashes red and shakes');
  ok(evaluate(context, "timers.some(timer => timer.ms === 400) && timers.some(timer => timer.ms === 1500)"), 'shake lasts 400 ms, banner 1.5 s');
  vm.runInContext('flushTimers(1500)', context);
  ok(evaluate(context, 'meterText()') === 'COMBO x1 ▱▱ next x2: 2 to go' && !evaluate(context, "classes.has('broken')"), 'after 1.5 s the meter is back to x1');
  vm.runInContext("cleanJob(50); matchElapsedFrames = 60; gameEvents.emit('job:fail', { job: 'taxi' })", context);
  ok(evaluate(context, 'meterText()') === 'COMBO BROKEN · job failed', 'losing x1 shows no multiplier arrow');
}

console.log('5) markup, i18n and source guards');
{
  const html = read('index.html');
  const source = read('js/runs/combo-meter.js');
  const i18n = read('js/core/i18n.js');
  ok(/<div id="shiftHud" class="hidden"><\/div>\s*<div id="comboMeter" class="hidden"><\/div>/.test(html), '#comboMeter sits right after #shiftHud');
  ok(/<div id="hudCentre">\s*<div id="mpBadge"/.test(html), '#mpBadge stays the first child of #hudCentre');
  const shiftPanel = html.slice(html.indexOf('<div id="shiftPanel"'), html.indexOf('<div id="racePanel"'));
  ok(shiftPanel.includes('data-i18n="combo.howto"'), 'how-to line is in #shiftPanel');
  ok(html.indexOf('src="js/runs/combo-meter.js"') > html.indexOf('src="js/runs/combo-run.js"'), 'combo-meter.js loads after combo-run.js');
  ok(html.includes('#comboMeter.pulse .combo-x { animation:comboPulse .3s'), 'the 300 ms pulse scales the multiplier label only');
  const portraitTouchBlock = html.slice(html.indexOf('body.touch #hudTop { display:flex; flex-direction:column'));
  ok(portraitTouchBlock.slice(0, 900).includes('body.touch #comboMeter .combo-next { display:none; }'), 'portrait touch drops the next-step text');
  ok(source.split('\n').length <= 180, 'combo-meter.js stays within 180 lines');
  ok(!source.includes('innerHTML') && !/\/\/|\/\*/.test(source), 'combo-meter.js sets text with textContent and has no comments');
  const keys = ['label', 'x', 'max', 'next', 'broken', 'reason.fail', 'reason.crash', 'reason.wanted', 'reason.down', 'howto'];
  for (const key of keys) ok(i18n.split(`'combo.${key}':`).length === 3, `combo.${key} is in STR.it and STR.en`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
