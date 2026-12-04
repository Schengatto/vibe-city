import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, readUiSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const NOW_MS = Date.UTC(2026, 11, 4, 12);
const cardSource = readSource('challenges/challenge-link-card.js');
const runSource = readSource('runs/run.js');
const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const b64url = value => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

function loadCard() {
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
  vm.runInContext(`
    var pendingChallengeLink = null;
    var playerName = '';
    var ROOM_FROM_URL = null;
    var calls = [];
    var elements = {};
    var makeElement = () => ({ textContent: '', hiddenClass: false, focused: false,
      classList: { toggle(name, on) { this.owner.hiddenClass = on; } }, focus() { this.focused = true; } });
    for (const id of ['challengeLinkWho', 'challengeLinkWhat', 'challengeLinkRules', 'challengeLinkPractice', 'nameInput']) {
      elements['#' + id] = makeElement(); elements['#' + id].classList.owner = elements['#' + id];
    }
    var $ = selector => elements[selector] || null;
    var showPanel = id => calls.push('panel:' + id);
    var showMenu = () => calls.push('menu');
    var showJoinPanel = () => calls.push('join');
    var launchRun = config => calls.push({ launched: config });
  `, context);
  vm.runInContext(cardSource, context, { filename: 'challenges/challenge-link-card.js' });
  return context;
}

const context = loadCard();
const evaluate = source => JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context));
const setLang = lang => vm.runInContext(`LANG = '${lang}'`, context);
const decodeInto = (name, payload) => vm.runInContext(`${name} = decodeChallengeLink(${JSON.stringify(b64url(payload))}, ${NOW_MS}).link`, context);
const cardText = name => evaluate(`challengeLinkCardText(${name})`);

vm.runInContext('var shiftOn, shiftOff, dailyNow, dailyEnded;', context);
decodeInto('shiftOn', { v: 1, m: 'shift', j: 'pizza', r: 'K7XR2D', k: 1, s: 4320, p: 'Enrico' });
decodeInto('shiftOff', { v: 1, m: 'shift', j: 'taxi', r: 'K7XR2D', k: 0, s: 999, p: 'Ada' });
decodeInto('dailyNow', { v: 1, m: 'daily', c: 'daily:2026-12-04', s: 4320, p: 'Enrico' });
decodeInto('dailyEnded', { v: 1, m: 'daily', c: 'daily:2026-12-01', s: 4320, p: 'Enrico' });
ok(evaluate('[shiftOn, shiftOff, dailyNow, dailyEnded].every(Boolean)'), 'all four fixture links decode');

console.log('Card text (en)');
setLang('en');
const shiftText = cardText('shiftOn');
ok(shiftText.who === 'Enrico challenges you', `who names the sender (${shiftText.who})`);
ok(shiftText.what === 'Beat 4,320 in a 🍕 Pizza shift', `what shows score with separators, glyph and job (${shiftText.what})`);
ok(shiftText.rules === '5 min · with weapons', `shift rules show minutes and violence on (${shiftText.rules})`);
ok(shiftText.practiceNote === '', 'shift has no practice note');
const shiftOffText = cardText('shiftOff');
ok(shiftOffText.rules === '5 min · no weapons' && shiftOffText.what === 'Beat 999 in a 🚕 Taxi shift', `violence off and small score (${shiftOffText.rules} / ${shiftOffText.what})`);
const dailyText = cardText('dailyNow');
const dailyJob = evaluate('challengeLinkJobLabel(challengeById("daily:2026-12-04").job)');
ok(dailyText.what.startsWith('Beat 4,320 in the ' + dailyJob + ' daily challenge of '), `current daily what names job and period (${dailyText.what})`);
ok(/^\d+ min · small city · Mutators?: .+/.test(dailyText.rules), `daily rules show minutes, city and mutators (${dailyText.rules})`);
ok(dailyText.practiceNote === '', 'current daily has no practice note');
const endedText = cardText('dailyEnded');
ok(endedText.practiceNote === 'This challenge has ended: practice only, not ranked', 'ended daily shows the practice note');
ok(!Object.values(endedText).some(value => /[<>]/.test(value)), 'card strings carry no markup');

console.log('Card text (it)');
setLang('it');
const shiftTextIt = cardText('shiftOn');
ok(shiftTextIt.who === 'Enrico ti sfida' && shiftTextIt.what === 'Batti 4.320 in una partita 🍕 Pizza contro il tempo', `italian card (${shiftTextIt.who} / ${shiftTextIt.what})`);
ok(cardText('dailyEnded').practiceNote.length > 0, 'italian practice note present');
setLang('en');

console.log('Run config');
const shiftOnConfig = evaluate('challengeLinkRunConfig(shiftOn)');
ok(shiftOnConfig.mode === 'shift' && shiftOnConfig.job === 'pizza' && shiftOnConfig.roomCode === 'K7XR2D' && shiftOnConfig.minutes === 5, 'shift config keeps job, room and minutes');
ok(shiftOnConfig.violence === true, 'k=1 gives violence true');
ok(evaluate('challengeLinkRunConfig(shiftOff)').violence === false, 'k=0 gives violence false');
ok(shiftOnConfig.target.score === 4320 && shiftOnConfig.target.from === 'Enrico', 'shift config keeps the target');
const dailyConfig = evaluate('challengeLinkRunConfig(dailyNow)');
ok(dailyConfig.mode === 'daily' && dailyConfig.challengeId === 'daily:2026-12-04' && !('practice' in dailyConfig), 'current daily config is ranked');
ok(dailyConfig.target.score === 4320, 'daily config keeps the target');
const challengeShape = evaluate('challengeRunConfig(challengeById("daily:2026-12-04"), false)');
ok(Object.keys(challengeShape).every(key => JSON.stringify(dailyConfig[key]) === JSON.stringify(challengeShape[key])), 'daily config matches the challenge panel run config');
const endedConfig = evaluate('challengeLinkRunConfig(dailyEnded)');
ok(endedConfig.practice === true && endedConfig.target.from === 'Enrico', 'ended daily config is practice and keeps the target');
ok(evaluate('dailyEnded.practice === true && !("practice" in dailyEnded.runConfig)'), 'the decoded link is not mutated');

console.log('Routing and actions');
const resetCalls = () => vm.runInContext('calls = []', context);
resetCalls();
ok(evaluate('routeToChallengeLink()') === false && evaluate('calls').length === 0, 'no pending link: no routing');
vm.runInContext('pendingChallengeLink = dailyEnded; playerName = ""', context);
ok(evaluate('routeToChallengeLink()') === true && evaluate('calls')[0] === 'panel:namePanel' && evaluate('elements["#nameInput"].focused'), 'pending link without a name goes to the name panel');
resetCalls();
vm.runInContext('playerName = "Bea"', context);
ok(evaluate('routeToChallengeLink()') === true && evaluate('calls')[0] === 'panel:challengeLinkPanel', 'pending link with a name opens the card');
ok(evaluate('elements["#challengeLinkWho"].textContent') === 'Enrico challenges you' && evaluate('elements["#challengeLinkPractice"].hiddenClass') === false, 'card filled, practice note visible');
vm.runInContext('showChallengeLinkCard(shiftOn)', context);
ok(evaluate('elements["#challengeLinkPractice"].hiddenClass') === true, 'practice note hidden for a ranked link');
resetCalls();
vm.runInContext('acceptChallengeLink()', context);
ok(evaluate('pendingChallengeLink') === null && evaluate('calls')[0].launched.practice === true, 'accept clears the link and launches its run config');
resetCalls();
vm.runInContext('acceptChallengeLink()', context);
ok(evaluate('calls').length === 0, 'accept without a pending link does nothing');
vm.runInContext('pendingChallengeLink = shiftOn; dismissChallengeLink()', context);
ok(evaluate('pendingChallengeLink') === null && evaluate('calls')[0] === 'menu', 'not now clears the link and shows the menu');
resetCalls();
vm.runInContext('pendingChallengeLink = shiftOn; ROOM_FROM_URL = "ABCD"; dismissChallengeLink()', context);
ok(evaluate('calls')[0] === 'join', 'not now with a room code falls back to the join panel');

console.log('Source guards');
ok(cardSource.includes('textContent') && !/innerHTML|insertAdjacentHTML|outerHTML/.test(cardSource), 'card renders with textContent only');
const panelStart = html.indexOf('<div id="challengeLinkPanel"');
const panelMarkup = html.slice(panelStart, html.indexOf('<div id="shiftPanel"', panelStart));
ok(panelStart > 0 && /^<div id="challengeLinkPanel" class="menu-screen hidden">/.test(panelMarkup), '#challengeLinkPanel is a hidden menu screen');
ok(!panelMarkup.includes('data-i18n-html'), 'card markup has no data-i18n-html');
ok(['challengeLinkBack', 'challengeLinkWho', 'challengeLinkWhat', 'challengeLinkRules', 'challengeLinkPractice', 'challengeLinkAccept', 'challengeLinkNotNow'].every(id => panelMarkup.includes(`id="${id}"`)), 'card markup holds every element');
ok(/challenge-link\.js"><\/script>\n\s*<script src="js\/challenges\/challenge-link-card\.js"><\/script>/.test(html), 'card script loads right after the codec');
const uiSource = readUiSource();
ok(/const PANELS = \[[^\]]*'challengeLinkPanel'/.test(uiSource), 'PANELS lists the card');
ok(/storePlayerName\(validation\.name\);\n\s*if \(!routeToChallengeLink\(\)\) showMenu\(\);/.test(uiSource), 'confirmName routes to the card when a link is pending');
ok(/else if \(pendingChallengeLink\) routeToChallengeLink\(\);\nelse if \(ROOM_FROM_URL\) showJoinPanel\(\);/.test(uiSource), 'boot routes to the card before the room code fallback');
ok(['challengeLinkAccept', 'challengeLinkNotNow', 'challengeLinkBack'].every(id => uiSource.includes(`onClick('${id}'`)), 'card buttons are wired');
ok(cardSource.split('\n').length <= 180, 'card file stays under 180 lines');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
