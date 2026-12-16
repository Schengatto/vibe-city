import vm from 'node:vm';
import { readUiSource, readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const html = readSource('../index.html');
const uiSource = readUiSource();
const inputSource = readSource('ui/input.js');
const i18nSource = readSource('core/i18n.js');
const pauseMarkup = html.slice(html.indexOf('<div id="pause"'), html.indexOf('<div id="gameOver"'));
const sectionMarkup = id => pauseMarkup.slice(pauseMarkup.indexOf(`<section id="${id}"`), pauseMarkup.indexOf('</section>', pauseMarkup.indexOf(`<section id="${id}"`)));
const existsInBothLanguages = key => i18nSource.split(`'${key}':`).length === 3;

console.log('1) no guide over the game');
ok(!html.includes('id="hint"') && !/#hint\b/.test(html), 'no controls box is drawn over the game');
ok(!/KeyH|toggleHelp/.test(inputSource + uiSource), 'H no longer toggles an in-game guide');
ok(!/'(hint|guide)\.(short|full|key|title|controls|tips)':/.test(i18nSource), 'old in-game guide strings are gone');

console.log('2) pause markup');
ok(/data-pause-page="controls" data-i18n="pause\.controls"/.test(pauseMarkup) && /data-pause-page="howto" data-i18n="pause\.howto"/.test(pauseMarkup), 'pause menu has a Controls entry and a How to play entry');
const controlsPage = sectionMarkup('pauseControls');
const howtoPage = sectionMarkup('pauseHowto');
ok(controlsPage.includes('<h2 id="pauseControlsTitle"') && howtoPage.includes('<h2 id="pauseHowtoTitle"'), 'each page has its own title');
ok(['howto.kb1', 'howto.kb3', 'howto.kbHose', 'howto.kb4', 'howto.kb5', 'howto.kb7', 'howto.kb8', 'howto.kbVest', 'howto.kbOil', 'howto.kb6', 'howto.kbMap', 'howto.kbScore', 'howto.kbEmote', 'howto.kb9']
  .every(key => controlsPage.includes(`data-i18n-html="${key}"`)), 'controls page lists every keyboard shortcut of the old guide');
ok([1, 2, 3, 4, 5, 6, 7].every(index => controlsPage.includes(`data-i18n="howto.t${index}"`)), 'controls page lists the touch controls');
ok([1, 2, 3, 4, 5].every(index => howtoPage.includes(`data-i18n-html="howto.job${index}"`)) && [1, 2, 3, 4, 5, 6].every(index => howtoPage.includes(`data-i18n-html="howto.city${index}"`)) && howtoPage.includes('data-i18n-html="howto.cityBust"'), 'how to play page covers jobs, city and arrests');
ok(controlsPage.includes('class="mbtn pause-page-back"') && howtoPage.includes('class="mbtn pause-page-back"'), 'each page has a back button');
ok(['pause.controls', 'pause.howto', 'pause.back', 'howto.kbHose', 'howto.kbVest', 'howto.kbOil', 'howto.kbMap', 'howto.kbScore', 'howto.kbEmote', 'howto.cityBust'].every(existsInBothLanguages), 'new strings exist in it and en');

console.log('3) pause styles');
ok(/#pause\[data-page="controls"\] #pauseControls, #pause\[data-page="howto"\] #pauseHowto \{ display:flex; \}/.test(html), 'only the chosen page is shown');
ok(/#pause\[data-page\] > :not\(\.pause-page\) \{ display:none; \}/.test(html), 'an open page hides the pause buttons and title');
ok(/body\.touch #pause \.pg-kb, body:not\(\.touch\) #pause \.pg-touch \{ display:none; \}/.test(html), 'controls page shows the scheme of the device');
ok(/#pause \.keycap \{[^}]*var\(--vc-mint\)[^}]*'Bungee'/.test(html) && /#pause \.pg-group \{[^}]*'Bungee'[^}]*var\(--vc-pink\)/.test(html), 'pages use the Vice City menu palette and font');

ok(html.includes('body:has(#pause:not(.hidden)) #hudTop { visibility:hidden; }'), 'the in-match menu hides the top HUD so its title never overlaps it');

console.log('4) navigation');
const elements = {};
const fakeElement = selector => {
  const classes = new Set(selector === '#pause' ? [] : ['hidden']);
  return { selector, focused: false, textContent: '', disabled: false, dataset: {}, focus() { this.focused = true; },
    classList: { contains: name => classes.has(name), add: name => classes.add(name), remove: name => classes.delete(name),
      toggle: (name, force) => ((force ?? !classes.has(name)) ? classes.add(name) : classes.delete(name)) } };
};
const context = { started: true, paused: true, runConfig: null, gameMinutes: 30, timeLeft: 754 * 60, netActive: () => false,
  t: (key, params) => params ? key + ' ' + JSON.stringify(params) : key, engineGain() {}, releaseHeldInput() {} };
context.$ = selector => (elements[selector] ||= fakeElement(selector));
vm.createContext(context);
const uiMatchSource = readSource('ui/ui-match.js');
const hudSource = readSource('ui/ui-hud.js');
vm.runInContext(['PAUSE_PAGE_SECTIONS', 'currentPausePage', 'showPausePage', 'togglePause'].map(name => extractTopLevel(uiMatchSource, name)).join('\n') + '\n' +
  ['updatePauseClock', 'renderPauseHeading'].map(name => extractTopLevel(hudSource, name)).join('\n') + '\n' +
  extractTopLevel(readSource('ui/public-games.js'), 'formatTimeLeft'), context);
const page = () => vm.runInContext('currentPausePage()', context);
const isPaused = () => vm.runInContext('paused', context);

vm.runInContext("showPausePage('controls')", context);
ok(page() === 'controls' && elements['#pauseControls .pause-page-back'].focused, 'Controls opens its page and focuses its back button');
vm.runInContext('togglePause()', context);
ok(page() === '' && isPaused() && elements['[data-pause-page="controls"]'].focused, 'Esc goes back to the pause list without resuming, on the Controls entry');
context.$('#pauseHowto .pause-page-body').scrollTop = 207;
vm.runInContext("showPausePage('howto')", context);
ok(elements['#pauseHowto .pause-page-body'].scrollTop === 0, 'a reopened page starts from the top');
vm.runInContext("showPausePage('')", context);
ok(page() === '' && elements['[data-pause-page="howto"]'].focused, 'back returns focus to the How to play entry');
vm.runInContext("showPausePage('howto'); paused = false; togglePause()", context);
ok(page() === '' && isPaused(), 'a fresh pause always opens on the button list');
ok(elements['#pauseTitle'].textContent === 'pause.title' && elements['#pauseClock'].classList.contains('hidden') && elements['#quitBtn'].textContent === 'pause.quit', 'single player keeps the pause title, no clock, and the save-score quit');
vm.runInContext('togglePause()', context);

console.log('5) multiplayer match menu');
context.netActive = () => true;
vm.runInContext('togglePause()', context);
ok(isPaused() && elements['#pauseTitle'].textContent === 'pause.mpTitle', 'the multiplayer menu says the match is in progress, not paused');
ok(!elements['#pauseClock'].classList.contains('hidden') && elements['#pauseClock'].textContent === 'pause.timeLeft {"time":"12:34"}', 'the time left shows as mm:ss');
ok(elements['#quitBtn'].textContent === 'pause.leave', 'the quit button leaves the match');
context.timeLeft = 753 * 60 + 1;
vm.runInContext('updatePauseClock()', context);
ok(elements['#pauseClock'].textContent === 'pause.timeLeft {"time":"12:34"}', 'partial seconds round up like the HUD timer');
context.timeLeft = 61 * 60;
vm.runInContext('updatePauseClock()', context);
ok(elements['#pauseClock'].textContent === 'pause.timeLeft {"time":"01:01"}', 'the clock updates while the menu is open');
context.gameMinutes = 0;
vm.runInContext('updatePauseClock()', context);
ok(elements['#pauseClock'].classList.contains('hidden'), 'an untimed room shows no clock');
context.gameMinutes = 30;
vm.runInContext('togglePause()', context);
ok(!isPaused() && elements['#pauseClock'].classList.contains('hidden'), 'closing the menu hides the clock');
ok(/if \(paused && !netActive\(\)\) \{ _loopLast = t; resetFrameMonitor\(\); return; \}/.test(hudSource), 'the game loop freezes only in single player, the multiplayer match keeps running under the menu');
ok(/if \(\(frame & 7\) === 0\) \{[^}]*updatePauseClock\(\);/.test(hudSource), 'the loop refreshes the menu clock');
const endGameSource = extractTopLevel(uiMatchSource, 'endGame');
ok(/t\(matchEndTitleKey\(reason\)\)/.test(endGameSource), 'the result title comes from the end reason');
const closingAt = endGameSource.indexOf('if (matchEndClosesSocket(reason)) netShutdown();');
ok(closingAt > endGameSource.indexOf('awardMatchXp(') && closingAt > endGameSource.indexOf('renderLadder()'), 'leaving closes the room connection after the results and XP are computed');
const leaveAt = endGameSource.indexOf("if (reason === 'quit') netSend({ t: 'leave', quit: true });");
ok(leaveAt > endGameSource.indexOf('awardMatchXp(') && leaveAt < closingAt, 'quitting tells the server to free the seat before the socket closes');
ok(/if \(reason === 'quit' \|\| reason === 'restart'\) abortInMatchRun\(\);/.test(endGameSource), 'a server restart aborts a running call like a quit');

console.log('6) match end reasons');
const endContext = {};
vm.createContext(endContext);
vm.runInContext(['matchEndTitleKey', 'matchEndClosesSocket'].map(name => extractTopLevel(uiMatchSource, name)).join('\n'), endContext);
ok(vm.runInContext("['time', 'quit', 'restart'].map(matchEndTitleKey).join()", endContext) === 'go.time,go.left,go.restart', 'each end reason has its own title');
ok(vm.runInContext("['time', 'quit', 'restart'].map(matchEndClosesSocket).join()", endContext) === 'false,true,true', 'quit and restart close the socket, a timed end keeps it for the next round');
const netRoomSource = readSource('net/net-room.js');
const shutdownCalls = [];
const shutdownContext = { started: true, net: { wantOpen: true, reconnT: 7 }, clearTimeout: id => shutdownCalls.push('clear ' + id),
  simHostStop: () => shutdownCalls.push('simStop'), endGame: reason => shutdownCalls.push('end ' + reason), netShutdown: () => shutdownCalls.push('shutdown') };
vm.createContext(shutdownContext);
vm.runInContext(extractTopLevel(netRoomSource, 'netOnServerShutdown') + '\nnetOnServerShutdown();', shutdownContext);
ok(shutdownContext.net.wantOpen === false && shutdownCalls.join() === 'clear 7,simStop,end restart', 'a shutdown notice stops reconnecting and ends the match as interrupted');
shutdownCalls.length = 0;
shutdownContext.started = false;
vm.runInContext('netOnServerShutdown();', shutdownContext);
ok(shutdownCalls.join() === 'clear 7,simStop,shutdown', 'a shutdown notice outside a match only closes the connection');
ok(/case 'shutdown': netOnServerShutdown\(\); break;/.test(netRoomSource), 'the client handles the server shutdown message');
ok(existsInBothLanguages('go.restart') && /'go\.restart': '[^']*nuova versione'/.test(i18nSource) && /'go\.restart': '[^']*new version is being deployed'/.test(i18nSource), 'the interrupted title says a new version is coming');
ok(readSource('ui/public-games.js').includes("return endReason === 'time' && !!arenaCode && roomCode === arenaCode;"), 'an interrupted arena round offers no next round');
ok(pauseMarkup.includes('<h2 id="pauseTitle" data-i18n="pause.title">') && pauseMarkup.includes('<div id="pauseClock" class="hidden"'), 'pause markup has a title id and a hidden clock');
ok(['pause.mpTitle', 'pause.timeLeft', 'pause.leave', 'go.left', 'go.restart'].every(existsInBothLanguages), 'multiplayer menu strings exist in it and en');
ok(!/salva|save/i.test(i18nSource.match(/'pause\.leave': '([^']*)'/)[1] + i18nSource.match(/'go\.left': '([^']*)'/)[1]), 'leaving never mentions saving the score');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
