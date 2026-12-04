import { createShareHarness, createTestReporter, ORIGIN, shareSource, html } from './challenge-share-test-kit.mjs';

const { ok, finish } = createTestReporter();
const { evaluate, run, shiftResult, shiftConfig } = createShareHarness();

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
ok(shared.length === 1 && shared[0].url.startsWith(ORIGIN + '/#ch=') && shared[0].title && shared[0].text, 'native share gets title, text and url');
ok(run('navigator.clipboard.copied') === undefined, 'native share success does not touch the clipboard');

useEnvironment("navigator = { share() { const error = new Error('cancel'); error.name = 'AbortError'; return Promise.reject(error); }, clipboard: { writeText(text) { this.copied = text; return Promise.resolve(); } } };");
run(`runShareHandler(${shiftResultJson})()`);
await flush();
ok(run('navigator.clipboard.copied') === undefined && field().hiddenClass === true, 'AbortError is ignored');

useEnvironment("navigator = { share() { return Promise.reject(new Error('denied')); }, clipboard: { writeText(text) { this.copied = text; return Promise.resolve(); } } };");
run(`runShareHandler(${shiftResultJson})()`);
await flush();
ok(String(run('navigator.clipboard.copied')).startsWith(ORIGIN + '/#ch='), 'a share failure falls to the clipboard');
ok(button().textContent === 'Link copied' && run('timers.length') === 1 && run('timers[0].ms') === 1500, 'copy shows Link copied for 1500 ms');
run('timers[0].callback()');
ok(button().textContent === '📤 Share', 'the label returns after the timer');

useEnvironment("navigator = { clipboard: { writeText() { return Promise.reject(new Error('denied')); } } };");
run(`runShareHandler(${shiftResultJson})()`);
await flush();
ok(field().hiddenClass === false && field().value.startsWith(ORIGIN + '/#ch=') && field().focused && field().selected, 'clipboard failure shows the read-only field selected');

useEnvironment('navigator = {};');
run(`runShareHandler(${shiftResultJson})()`);
ok(field().hiddenClass === false && field().value.startsWith(ORIGIN + '/#ch='), 'no share and no clipboard shows the field');
run(`runShareHandler(${JSON.stringify({ ...shiftResult, complete: false })})`);
ok(field().hiddenClass === true && field().value === '', 'building a new handler resets the field');

console.log('4) guards');
ok(!/\b(let|var|const)\s+runShareHandler\b/.test(shareSource), 'challenge-share.js never redeclares runShareHandler');
ok(!shareSource.includes('innerHTML') && shareSource.includes('textContent'), 'challenge-share.js uses textContent, never innerHTML');
ok(!/id="challengeLinkField"[^>]*data-i18n-html/.test(html) && !/id="runShare"[^>]*data-i18n-html/.test(html), 'new elements carry no data-i18n-html');
ok(/<input id="challengeLinkField"[^>]*\breadonly\b/.test(html), 'challengeLinkField is read-only');
ok(html.indexOf('js/challenges/challenge-share.js') > html.indexOf('js/challenges/challenge-link-card.js'), 'index.html loads challenge-share.js after the card');
ok(shareSource.split('\n').length <= 180, 'challenge-share.js stays under 180 lines');

finish();
