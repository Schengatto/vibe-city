import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const read = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
const json = value => JSON.stringify(value);
const TOAST_FILES = ['core/game-events.js', 'achievements/achievements-freight-rules.js', 'achievements/achievements-rules.js', 'achievements/achievements.js', 'achievements/achievements-import.js', 'achievements/achievements-run.js', 'achievements/achievements-toast.js'];

const boot = (anchorRects = {}) => {
  const context = vm.createContext({ console });
  context.__anchorRects = JSON.stringify(anchorRects);
  vm.runInContext(`
    var storeData = {};
    var store = { get: (key, fallback) => storeData[key] || fallback, set(key, value) { storeData[key] = value; } };
    var matchElapsedFrames = 0;
    var wanted = 0;
    var player = { car: null };
    var runConfig = null;
    var multiplayer = false;
    var netActive = () => multiplayer;
    var t = key => key;
    var coins = 0;
    var sfx = { coin() { coins++; } };
    var timeouts = [];
    var intervals = [];
    var setTimeout = (callback, delay) => { timeouts.push({ callback, delay }); return timeouts.length; };
    var setInterval = (callback, delay) => { intervals.push({ callback, delay, live: true }); return intervals.length; };
    var clearInterval = handle => { if (intervals[handle - 1]) intervals[handle - 1].live = false; };
    var runNextTimeout = () => timeouts.shift().callback();
    var anchorRects = JSON.parse(__anchorRects);
    var window = { innerHeight: 720 };
    var bandBottom = 140;
    var hudBandBottom = () => bandBottom;
    var classes = new Set();
    var toastName = { textContent: '' };
    var toastDesc = { textContent: '' };
    var toastElement = {
      style: {},
      offsetHeight: 70,
      classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
      querySelector: selector => selector === '.ach-toast-name' ? toastName : toastDesc,
    };
    var document = {
      getElementById: id => id === 'achToast' ? toastElement : null,
      querySelector: selector => anchorRects[selector] ? { getBoundingClientRect: () => anchorRects[selector] } : null,
    };
  `, context);
  for (const file of TOAST_FILES) vm.runInContext(read(file), context, { filename: file });
  vm.runInContext('gameEvents.enabled = true;', context);
  return source => vm.runInContext(source, context);
};

console.log('queue admission');
let run = boot();
ok(json(run(`achAdmitToasts(['heavyMetal', 'retiredId', 'firstShift', 'goldAny', 'taxi25', 'pizza25'])`)) === json(['firstShift', 'taxi25', 'pizza25']),
   'waiting toasts sorted in catalogue order, unknown ids dropped, capped at 3');
ok(run(`ACH_TOAST_QUEUE_MAX`) === 3 && run(`ACH_TOAST_MS`) === 4000, 'cap 3 waiting, 4 s per toast');
ok(json(run(`const sameQueue = ['goldAny', 'firstShift']; achAdmitToasts(sameQueue) === sameQueue && sameQueue`)) === json(['firstShift', 'goldAny']),
   'admission reorders the shared queue in place');

console.log('several unlocks in one event');
run = boot();
run(`
  gameEvents.emit('run:start', { mode: 'shift', job: 'taxi' });
  gameEvents.emit('run:end', { mode: 'shift', job: 'taxi', score: 900, medal: 'gold', complete: true, newBest: false, jobsDone: 5, jobsFailed: 0 });
`);
ok(run(`toastName.textContent`) === 'ach.firstShift.name' && run(`toastDesc.textContent`) === 'ach.firstShift.desc', 'first unlock in catalogue order shown at once');
ok(run(`classes.has('show')`) && run(`coins`) === 1, 'card shown with one coin sound');
ok(json(run(`achToastQueue`)) === json(['bulletproof', 'bronzeAny', 'silverAny']), 'three wait in catalogue order, the rest are not queued');
ok(['goldAny', 'pacifist'].every(id => run(`Number.isFinite(achProgress.unlocked.${id})`)), 'dropped toasts stay unlocked for the panel');
ok(run(`timeouts.length === 1 && timeouts[0].delay === ACH_TOAST_MS`), 'card stays for ACH_TOAST_MS');

console.log('drain');
run(`runNextTimeout()`);
ok(!run(`classes.has('show')`) && run(`intervals.every(interval => !interval.live)`), 'card hidden and placement timer stopped after 4 s');
ok(run(`timeouts.length === 1 && timeouts[0].delay === ACH_TOAST_SWAP_MS`), 'next card waits for the slide-out');
run(`gameEvents.emit('vehicle:enter', { vehicleKind: 'tank' })`);
ok(run(`coins`) === 1 && json(run(`achToastQueue`)) === json(['bulletproof', 'bronzeAny', 'silverAny']), 'an unlock between two cards does not start a second card and stays capped');
run(`runNextTimeout()`);
ok(run(`toastName.textContent`) === 'ach.bulletproof.name' && run(`coins`) === 2 && run(`classes.has('show')`), 'next card shown from the queue');
run(`while (timeouts.length) runNextTimeout();`);
ok(run(`coins`) === 4 && run(`achToastQueue.length`) === 0 && !run(`achToastBusy`), 'queue drained, toast idle');
run(`gameEvents.emit('wanted:change', { from: 4, to: 5 })`);
ok(run(`toastName.textContent`) === 'ach.fiveStars.name' && run(`coins`) === 5, 'an idle toast shows the next unlock at once');

console.log('multiplayer');
run = boot();
run(`multiplayer = true; achToastQueue.push('tankDriver', 'garage'); achOnUnlock();`);
ok(run(`coins`) === 0 && !run(`classes.has('show')`) && run(`achToastQueue.length`) === 0 && !run(`achToastBusy`), 'never shown in MP, queue cleared');

console.log('placement');
run = boot({ '#toast.show': { top: 600, bottom: 640 } });
run(`achPlaceToast()`);
ok(run(`toastElement.style.top`) === '148px', 'placed under the HUD top band, a bottom #toast ignored');
run = boot({ '#toast.show': { top: 58, bottom: 170 } });
run(`achPlaceToast()`);
ok(run(`toastElement.style.top`) === '178px', 'placed under a visible top #toast that reaches below the band');
run = boot();
run(`bandBottom = 0; achPlaceToast()`);
ok(run(`toastElement.style.top`) === '8px', 'empty band and no #toast keep the card at the top gap');

console.log('placement over the results screen');
const RESULT_CARD = '#runResultPanel:not(.hidden) .result-card';
const placeOverResults = rects => {
  run = boot(rects);
  run(`achPlaceToast()`);
  return run(`toastElement.style.top`);
};
const phoneCard = { [RESULT_CARD]: { top: 16, bottom: 700 }, [RESULT_CARD + ' .r-hero']: { top: 60, bottom: 150 } };
const phoneTrack = { [RESULT_CARD + ' .r-track:not(.hidden)']: { top: 186, bottom: 226 } };
ok(placeOverResults({ [RESULT_CARD]: { top: 150, bottom: 650 } }) === '72px', 'sits just above the results card when there is room, the HUD band ignored');
ok(placeOverResults({ ...phoneCard, ...phoneTrack }) === '234px', 'no room above: goes below the medal scale');
ok(placeOverResults(phoneCard) === '158px', 'no room above and no medal scale: goes below the score');
ok(placeOverResults({ [RESULT_CARD]: { top: 150, bottom: 650 }, '#toast.show': { top: 60, bottom: 95 } }) === '72px', 'a top #toast dimmed behind the results is ignored');
ok(placeOverResults({ [RESULT_CARD]: { top: -400, bottom: 300 }, [RESULT_CARD + ' .r-hero']: { top: -340, bottom: -250 } }) === '8px', 'a scrolled results card never pushes the toast off screen');

console.log('wiring');
const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
ok(['r-hero', 'r-track hidden'].every(className => html.includes(`class="${className}"`)) && /<div id="runResultPanel" class="hidden">\s*<section class="result-card /.test(html), 'results markup has the elements that the toast avoids');
ok(html.includes('.result-card .mbtn { text-align:center; }') && /\.result-card \.r-actions \.mbtn \{[^}]*padding:0 36px;/.test(html), 'results buttons centre their label');
const scriptAt = file => html.indexOf(`<script src="js/${file}"></script>`);
ok(scriptAt('achievements/achievements-toast.js') > scriptAt('achievements/achievements-run.js') && scriptAt('achievements/achievements-toast.js') < scriptAt('ui/ui-hud.js'), 'achievements-toast.js loads after the glue and before ui-*.js');
ok(/<div id="achToast"[^>]*>\s*<div class="ach-toast-head" data-i18n="ach\.toast">/.test(html), '#achToast card markup with the ach.toast header');
const toastCss = html.slice(html.indexOf('#achToast {'), html.indexOf('}', html.indexOf('#achToast {')));
ok(toastCss.includes('pointer-events:none') && /transform \.2s/.test(toastCss), 'card does not block input and slides in over 200 ms');
ok(/z-index:47/.test(toastCss), 'card sits above the results screen (45) and below the menu (50)');
const toastSource = read('achievements/achievements-toast.js');
ok(toastSource.split('\n').length <= 180 && !/\/\/|\/\*/.test(toastSource), 'achievements-toast.js under 180 lines with no comments');
ok(run(`(gameEvents.handlers['ach:unlock'] || []).length`) === 1, 'subscribes once to ach:unlock');

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
