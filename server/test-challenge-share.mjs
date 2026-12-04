import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const NOW_MS = Date.UTC(2026, 11, 4, 12);
const runSource = readSource('runs/run.js');
const shareSource = readSource('challenges/challenge-share.js');
const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const origin = 'https://vibecity.schengatto.com';

function loadShare() {
  const context = vm.createContext({ TextEncoder, TextDecoder, btoa, atob, Uint8Array });
  vm.runInContext(readSource('core/import-validators.js'), context);
  vm.runInContext(readSource('core/storage-move.js'), context);
  vm.runInContext(`${extractTopLevel(readSource('missions/shift.js'), 'SHIFT_JOBS')}\n${extractTopLevel(readSource('missions/job-score.js'), 'SHIFT_MINUTES')}`, context);
  vm.runInContext(readSource('runs/mutators.js'), context);
  vm.runInContext(readSource('core/i18n.js'), context);
  vm.runInContext(readSource('challenges/challenge-def.js'), context);
  vm.runInContext(readSource('challenges/challenge-link.js'), context);
  vm.runInContext(`${extractTopLevel(runSource, 'RUN_THOUSANDS_SEPARATORS')}\n${extractTopLevel(runSource, 'formatRunScore')}`, context);
  vm.runInContext(readSource('challenges/challenge-cards.js'), context);
  vm.runInContext(extractTopLevel(readSource('challenges/challenge-panel.js'), 'challengeRunConfig'), context);
  vm.runInContext(extractTopLevel(readSource('ui/public-games.js'), 'publicGameSizeKey'), context);
  vm.runInContext(`
    var pendingChallengeLink = null;
    var ROOM_FROM_URL = null;
    var playerName = 'Ada';
    var violenceOn = true;
    var runConfig = null;
    var runShareHandler = null;
    var elements = {};
    var timers = [];
    var setTimeout = (callback, ms) => timers.push({ callback, ms });
    var makeElement = () => ({ textContent: '', value: '', attributes: {}, hiddenClass: true, focused: false, selected: false,
      classList: { add(name) { if (name === 'hidden') this.owner.hiddenClass = true; }, remove(name) { if (name === 'hidden') this.owner.hiddenClass = false; } },
      setAttribute(name, value) { this.attributes[name] = value; }, focus() { this.focused = true; }, select() { this.selected = true; } });
    for (const id of ['runShare', 'challengeLinkField']) { elements['#' + id] = makeElement(); elements['#' + id].classList.owner = elements['#' + id]; }
    var $ = selector => elements[selector] || null;
    var navigator = {};
  `, context);
  vm.runInContext(readSource('challenges/challenge-link-card.js'), context, { filename: 'challenges/challenge-link-card.js' });
  vm.runInContext(shareSource, context, { filename: 'challenges/challenge-share.js' });
  return context;
}

const context = loadShare();
const evaluate = source => JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context));
const run = source => vm.runInContext(source, context);
const decodePayload = url => JSON.parse(Buffer.from(url.split('#ch=')[1], 'base64url').toString('utf8'));
const encodePayload = payload => Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
const buildShare = (result, config, sender) => evaluate(`buildResultChallengeShare(${JSON.stringify(result)}, ${JSON.stringify(config)}, ${JSON.stringify({ nowMs: NOW_MS, violence: true, name: 'Ada', ...sender })})`);
run("LANG = 'en'");

const shiftResult = { mode: 'shift', complete: true, score: 4210.4 };
const shiftConfig = { mode: 'shift', job: 'taxi', roomCode: 'GABCDE', mutators: [] };
const dailyId = evaluate(`currentChallengeIds(${NOW_MS}).daily`);
const weeklyId = evaluate(`currentChallengeIds(${NOW_MS}).weekly`);
const dailyConfig = { mode: 'daily', challengeId: dailyId, job: 'taxi', roomCode: 'PDAILY', mutators: [] };

console.log('1) buildResultChallengeShare');
const shiftShare = buildShare(shiftResult, shiftConfig, {});
const shiftPayload = decodePayload(shiftShare.url);
ok(shiftShare.url.startsWith(origin + '/#ch='), 'url starts with the canonical origin and #ch=');
ok(shiftPayload.m === 'shift' && shiftPayload.j === 'taxi' && shiftPayload.r === 'GABCDE' && shiftPayload.k === 1, 'payload keeps mode, job, room and armed flag');
ok(shiftPayload.s === 4210 && shiftPayload.p === 'Ada', 'payload carries the rounded score and the sender name');
ok(decodePayload(buildShare(shiftResult, shiftConfig, { violence: false }).url).k === 0, 'unarmed shift sets k to 0');
const dailyShare = buildShare({ mode: 'daily', complete: true, score: 900 }, dailyConfig, {});
ok(dailyShare !== null && decodePayload(dailyShare.url).c === dailyId, 'daily keeps the challenge id');
const weeklyShare = buildShare({ mode: 'weekly', complete: true, score: 900 }, { ...dailyConfig, mode: 'weekly', challengeId: weeklyId }, {});
ok(weeklyShare !== null && decodePayload(weeklyShare.url).c === weeklyId, 'weekly keeps the challenge id');
ok(buildShare({ mode: 'race', complete: true, score: 90 }, shiftConfig, {}) === null, 'race is not shareable');
ok(buildShare({ mode: 'survival', complete: true, score: 90 }, shiftConfig, {}) === null, 'survival is not shareable');
ok(buildShare({ ...shiftResult, complete: false }, shiftConfig, {}) === null, 'an incomplete run is not shareable');
ok(buildShare(shiftResult, { ...shiftConfig, mutators: ['rain'] }, {}) === null, 'a shift with mutators is not shareable');
ok(buildShare(shiftResult, shiftConfig, { name: '' }) === null, 'empty name is rejected');
ok(buildShare(shiftResult, shiftConfig, { name: 'x'.repeat(200) }) === null, 'too long name is rejected');
ok(buildShare(shiftResult, shiftConfig, { name: 'Ada‮evil' }) === null, 'bidi control char in the name is rejected');
ok(buildShare({ ...shiftResult, score: 10000001 }, shiftConfig, {}) === null, 'score above the maximum is rejected');
ok(buildShare({ ...shiftResult, score: -5 }, shiftConfig, {}) === null, 'negative score is rejected');
ok(buildShare({ ...shiftResult, score: 0 }, shiftConfig, {}) !== null, 'a zero score is shareable');
ok(shiftShare.title === 'Challenge on Vibe City', 'title comes from ch.shareTitle');
ok(shiftShare.text.startsWith('Ada challenges you: beat 4,210 in a ') && shiftShare.text.endsWith('shift'), `text names sender, formatted score and the mode (${shiftShare.text})`);

console.log('2) send it back');
const incoming = { v: 1, m: 'shift', j: 'pizza', r: 'K7XR2D', k: 0, s: 4320, p: 'Enrico' };
run(`var incomingLink = decodeChallengeLink(${JSON.stringify(encodePayload(incoming))}, ${NOW_MS}).link; var sendBackConfig = challengeLinkRunConfig(incomingLink);`);
const sendBackConfig = evaluate('sendBackConfig');
const sendBack = buildShare({ mode: 'shift', complete: true, score: 5000 }, sendBackConfig, { name: 'Bea', violence: sendBackConfig.violence });
const sendBackPayload = decodePayload(sendBack.url);
ok(sendBackPayload.j === 'pizza' && sendBackPayload.r === 'K7XR2D' && sendBackPayload.k === 0, 'send back keeps the same rules');
ok(sendBackPayload.s === 5000 && sendBackPayload.p === 'Bea', 'send back carries the new score and name');

console.log('3) share action');
const shiftResultJson = JSON.stringify(shiftResult);
function useEnvironment(setup) {
  run(`elements['#runShare'].textContent = ''; elements['#runShare'].attributes = {};
    elements['#challengeLinkField'].hiddenClass = true; elements['#challengeLinkField'].value = ''; elements['#challengeLinkField'].focused = false; elements['#challengeLinkField'].selected = false;
    timers.length = 0; runConfig = ${JSON.stringify(shiftConfig)}; playerName = 'Ada'; violenceOn = true; ${setup}`);
}
const flush = () => run('(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); })()');
const snapshot = id => evaluate(`(({ classList, ...rest }) => rest)(elements['#${id}'])`);
const field = () => snapshot('challengeLinkField');
const button = () => snapshot('runShare');

useEnvironment('runConfig = null;');
ok(run(`runShareHandler(${shiftResultJson})`) === null, 'no run config gives no share action');
useEnvironment("playerName = '';");
ok(run(`runShareHandler(${shiftResultJson})`) === null, 'no valid name gives no share action');

useEnvironment('navigator = {};');
ok(typeof run(`runShareHandler(${shiftResultJson})`) === 'function', 'a shareable run gives a click action');
ok(button().textContent === '📤 Share' && button().attributes['data-i18n'] === 'shift.share', 'plain run keeps the share label and key');
useEnvironment('navigator = {};');
run(`runShareHandler(${JSON.stringify({ ...shiftResult, target: { score: 4000, from: 'Enrico' } })})`);
ok(button().textContent === '⚔️ Send it back' && button().attributes['data-i18n'] === 'ch.sendBack', 'targeted run reads Send it back');

useEnvironment("navigator = { shared: [], share(data) { this.shared.push(data); return Promise.resolve(); }, clipboard: { writeText(text) { this.copied = text; return Promise.resolve(); } } };");
run(`runShareHandler(${shiftResultJson})()`);
await flush();
const shared = evaluate('navigator.shared');
ok(shared.length === 1 && shared[0].url.startsWith(origin + '/#ch=') && shared[0].title && shared[0].text, 'native share gets title, text and url');
ok(run('navigator.clipboard.copied') === undefined, 'native share success does not touch the clipboard');

useEnvironment("navigator = { share() { const error = new Error('cancel'); error.name = 'AbortError'; return Promise.reject(error); }, clipboard: { writeText(text) { this.copied = text; return Promise.resolve(); } } };");
run(`runShareHandler(${shiftResultJson})()`);
await flush();
ok(run('navigator.clipboard.copied') === undefined && field().hiddenClass === true, 'AbortError is ignored');

useEnvironment("navigator = { share() { return Promise.reject(new Error('denied')); }, clipboard: { writeText(text) { this.copied = text; return Promise.resolve(); } } };");
run(`runShareHandler(${shiftResultJson})()`);
await flush();
ok(String(run('navigator.clipboard.copied')).startsWith(origin + '/#ch='), 'a share failure falls to the clipboard');
ok(button().textContent === 'Link copied' && run('timers.length') === 1 && run('timers[0].ms') === 1500, 'copy shows Link copied for 1500 ms');
run('timers[0].callback()');
ok(button().textContent === '📤 Share', 'the label returns after the timer');

useEnvironment("navigator = { clipboard: { writeText() { return Promise.reject(new Error('denied')); } } };");
run(`runShareHandler(${shiftResultJson})()`);
await flush();
ok(field().hiddenClass === false && field().value.startsWith(origin + '/#ch=') && field().focused && field().selected, 'clipboard failure shows the read-only field selected');

useEnvironment('navigator = {};');
run(`runShareHandler(${shiftResultJson})()`);
ok(field().hiddenClass === false && field().value.startsWith(origin + '/#ch='), 'no share and no clipboard shows the field');
run(`runShareHandler(${JSON.stringify({ ...shiftResult, complete: false })})`);
ok(field().hiddenClass === true && field().value === '', 'building a new handler resets the field');

console.log('4) guards');
ok(!/\b(let|var|const)\s+runShareHandler\b/.test(shareSource), 'challenge-share.js never redeclares runShareHandler');
ok(!shareSource.includes('innerHTML') && shareSource.includes('textContent'), 'challenge-share.js uses textContent, never innerHTML');
ok(!/id="challengeLinkField"[^>]*data-i18n-html/.test(html) && !/id="runShare"[^>]*data-i18n-html/.test(html), 'new elements carry no data-i18n-html');
ok(/<input id="challengeLinkField"[^>]*\breadonly\b/.test(html), 'challengeLinkField is read-only');
ok(html.indexOf('js/challenges/challenge-share.js') > html.indexOf('js/challenges/challenge-link-card.js'), 'index.html loads challenge-share.js after the card');
ok(shareSource.split('\n').length <= 180, 'challenge-share.js stays under 180 lines');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
