import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, readUiSource, extractTopLevel } from './render-test-kit.mjs';
import { survivalRunGlobalsSource } from './challenge-share-test-kit.mjs';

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
  vm.runInContext(survivalRunGlobalsSource, context);
  vm.runInContext(`${extractTopLevel(readSource('race/race.js'), 'formatRaceTime')}\nrunModes.race = { lowerIsBetter: true, formatScore: formatRaceTime };`, context);
  for (const file of ['race/race-track.js', 'race/race-link.js']) vm.runInContext(readSource(file), context, { filename: file });
  vm.runInContext(readSource('challenges/challenge-cards.js'), context);
  vm.runInContext(extractTopLevel(readSource('challenges/challenge-panel.js'), 'challengeRunConfig'), context);
  vm.runInContext(extractTopLevel(readSource('ui/public-games.js'), 'publicGameSizeKey'), context);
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

const weeklyNowId = evaluate(`currentChallengeIds(${NOW_MS}).weekly`);
vm.runInContext('var shiftOn, shiftOff, dailyNow, dailyEnded, weeklyNow, survivalLink, raceLink;', context);
decodeInto('survivalLink', { v: 1, m: 'survival', s: 252000, p: 'Enrico' });
decodeInto('raceLink', { v: 1, m: 'race', r: 'GRNG72', s: 83456, p: 'Enrico' });
decodeInto('shiftOn', { v: 1, m: 'shift', j: 'pizza', r: 'K7XR2D', k: 1, s: 4320, p: 'Enrico' });
decodeInto('shiftOff', { v: 1, m: 'shift', j: 'taxi', r: 'GABCDE', k: 0, s: 999, p: 'Ada' });
decodeInto('dailyNow', { v: 1, m: 'daily', c: 'daily:2026-12-04', s: 4320, p: 'Enrico' });
decodeInto('dailyEnded', { v: 1, m: 'daily', c: 'daily:2026-12-01', s: 4320, p: 'Enrico' });
decodeInto('weeklyNow', { v: 1, m: 'weekly', c: weeklyNowId, s: 12000, p: 'Enrico' });
ok(evaluate('[shiftOn, shiftOff, dailyNow, dailyEnded, weeklyNow].every(Boolean)'), 'all five fixture links decode');
vm.runInContext(`var realChallengeIds = currentChallengeIds; var acceptNowMs = ${NOW_MS}; currentChallengeIds = () => realChallengeIds(acceptNowMs);`, context);

console.log('Card text (en)');
setLang('en');
const shiftText = cardText('shiftOn');
ok(shiftText.who === 'Enrico challenges you', `who names the sender (${shiftText.who})`);
ok(shiftText.what === 'Beat 4,320 in a 🍕 Pizza shift', `what shows score with separators, glyph and job (${shiftText.what})`);
ok(shiftText.rules === '5 min · small city · with weapons', `shift rules show minutes, city size of the room and violence on (${shiftText.rules})`);
ok(shiftText.practiceNote === '', 'shift has no practice note');
const shiftOffText = cardText('shiftOff');
ok(shiftOffText.rules === '5 min · large city · no weapons' && shiftOffText.what === 'Beat 999 in a 🚕 Taxi shift', `G room is a large city, violence off, small score (${shiftOffText.rules} / ${shiftOffText.what})`);
ok(shiftOffText.practiceNote === 'Without weapons: practice only, not ranked', `k=0 shift card warns it is practice only (${shiftOffText.practiceNote})`);
vm.runInContext('var savedSizeKey = publicGameSizeKey; publicGameSizeKey = undefined;', context);
ok(cardText('shiftOn').rules === '5 min · with weapons', 'no size helper: the city part is dropped, never "undefined"');
vm.runInContext('publicGameSizeKey = savedSizeKey;', context);
const dailyText = cardText('dailyNow');
const dailyJob = evaluate('challengeLinkJobLabel(challengeById("daily:2026-12-04").job)');
ok(dailyText.what.startsWith('Beat 4,320 in the ' + dailyJob + ' daily challenge of '), `current daily what names job and period (${dailyText.what})`);
ok(/^\d+ min · small city · Mutators?: .+/.test(dailyText.rules), `daily rules show minutes, city and mutators (${dailyText.rules})`);
ok(dailyText.practiceNote === '', 'current daily has no practice note');
const weeklyText = cardText('weeklyNow');
const weeklyJob = evaluate(`challengeLinkJobLabel(challengeById(${JSON.stringify(weeklyNowId)}).job)`);
ok(weeklyText.what === `Beat 12,000 in the ${weeklyJob} weekly challenge, Week ${Number(weeklyNowId.slice(-2))}`, `current weekly what names job and week (${weeklyText.what})`);
ok(/^\d+ min · medium city · Mutators?: .+/.test(weeklyText.rules) && weeklyText.practiceNote === '', `weekly rules show the medium city, no practice note (${weeklyText.rules})`);
const endedText = cardText('dailyEnded');
ok(endedText.practiceNote === 'This challenge has ended: practice only, not ranked', 'ended daily shows the practice note');
ok(!Object.values(endedText).some(value => /[<>]/.test(value)), 'card strings carry no markup');
const survivalText = cardText('survivalLink');
ok(survivalText.who === 'Enrico challenges you' && survivalText.what === 'Beat 4:12 in Survival', `survival what shows the target as time survived (${survivalText.what})`);
ok(survivalText.rules === 'Five stars · one life · small city' && survivalText.practiceNote === '', `survival rules, no practice note (${survivalText.rules})`);
const raceText = cardText('raceLink');
ok(raceText.who === 'Enrico challenges you' && raceText.what === 'Beat 1:23.45 on the Ring road race', `race what names the track and shows the target as a race time (${raceText.what})`);
ok(raceText.rules === 'Night · large city · lowest time wins' && raceText.practiceNote === '', `race rules show the time of day, no practice note (${raceText.rules})`);

console.log('Card text (it)');
setLang('it');
const shiftTextIt = cardText('shiftOn');
ok(shiftTextIt.who === 'Enrico ti sfida' && shiftTextIt.what === 'Batti 4.320 in una partita 🍕 Pizza contro il tempo', `italian card (${shiftTextIt.who} / ${shiftTextIt.what})`);
ok(shiftTextIt.rules === '5 min · città piccola · con armi', `italian shift rules (${shiftTextIt.rules})`);
ok(cardText('dailyEnded').practiceNote.length > 0, 'italian practice note present');
ok(/^\d+ min · città piccola · /.test(cardText('dailyNow').rules), 'italian daily city is lower case like the shift city');
const survivalTextIt = cardText('survivalLink');
ok(survivalTextIt.what === 'Batti 4:12 in Sopravvivenza' && survivalTextIt.rules === 'Cinque stelle · una sola vita · città piccola', `italian survival card (${survivalTextIt.what} / ${survivalTextIt.rules})`);
const raceTextIt = cardText('raceLink');
ok(raceTextIt.what === 'Batti 1:23.45 nella gara Circonvallazione' && raceTextIt.rules === 'Notte · città grande · vince il tempo più basso', `italian race card (${raceTextIt.what} / ${raceTextIt.rules})`);
setLang('en');

console.log('Run config');
const shiftOnConfig = evaluate('challengeLinkRunConfig(shiftOn)');
ok(shiftOnConfig.mode === 'shift' && shiftOnConfig.job === 'pizza' && shiftOnConfig.roomCode === 'K7XR2D' && shiftOnConfig.minutes === 5, 'shift config keeps job, room and minutes');
ok(shiftOnConfig.violence === true && !('practice' in shiftOnConfig), 'k=1 gives violence true and stays ranked (no practice field)');
const shiftOffConfig = evaluate('challengeLinkRunConfig(shiftOff)');
ok(shiftOffConfig.violence === false && shiftOffConfig.practice === true, 'k=0 gives violence false and a practice run, never ranked');
ok(shiftOnConfig.target.score === 4320 && shiftOnConfig.target.from === 'Enrico', 'shift config keeps the target');
const dailyConfig = evaluate('challengeLinkRunConfig(dailyNow)');
ok(dailyConfig.mode === 'daily' && dailyConfig.challengeId === 'daily:2026-12-04' && !('practice' in dailyConfig), 'current daily config is ranked');
ok(dailyConfig.target.score === 4320, 'daily config keeps the target');
const challengeShape = evaluate('challengeRunConfig(challengeById("daily:2026-12-04"), false)');
ok(Object.keys(challengeShape).every(key => JSON.stringify(dailyConfig[key]) === JSON.stringify(challengeShape[key])), 'daily config matches the challenge panel run config');
const endedConfig = evaluate('challengeLinkRunConfig(dailyEnded)');
ok(endedConfig.practice === true && endedConfig.target.from === 'Enrico', 'ended daily config is practice and keeps the target');
ok(evaluate('dailyEnded.practice === true && !("practice" in dailyEnded.runConfig)'), 'the decoded link is not mutated');
const weeklyConfig = evaluate('challengeLinkRunConfig(weeklyNow)');
ok(weeklyConfig.mode === 'weekly' && weeklyConfig.challengeId === weeklyNowId && !('practice' in weeklyConfig) && weeklyConfig.target.score === 12000, 'current weekly config is ranked and keeps the target');
const survivalConfig = evaluate('challengeLinkRunConfig(survivalLink)');
ok(survivalConfig.mode === 'survival' && /^P/.test(survivalConfig.roomCode) && JSON.stringify(survivalConfig.mutators) === '[]' && !('practice' in survivalConfig),
  'survival config is a ranked P city without mutators');
ok(survivalConfig.target.score === 252000 && survivalConfig.target.from === 'Enrico', 'survival config keeps the time target');
const raceConfig = evaluate('challengeLinkRunConfig(raceLink)');
ok(JSON.stringify(raceConfig) === JSON.stringify({ mode: 'race', roomCode: 'GRNG72', race: 2, ghost: 'pb', mutators: [], target: { score: 83456, from: 'Enrico' } }),
  `race config launches the linked race as is, ranked, with the time target (${JSON.stringify(raceConfig)})`);
vm.runInContext(`acceptNowMs = ${NOW_MS} + 2 * 86400000`, context);
const lateDailyConfig = evaluate('challengeLinkRunConfig(dailyNow)');
ok(evaluate('dailyNow.practice') === false && lateDailyConfig.practice === true, 'a daily that ended between boot and Accept launches as practice');
vm.runInContext(`acceptNowMs = ${NOW_MS}`, context);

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
ok(/storePlayerName\(validation\.name\);\n\s*if \(routeToChallengeLink\(\)\) return;\n\s*if \(isFirstRun\) startFirstRunMatch\(\); else showMenu\(\);/.test(uiSource), 'confirmName routes to the card when a link is pending');
ok(/else if \(pendingChallengeLink\) routeToChallengeLink\(\);\nelse if \(ROOM_FROM_URL\) showJoinPanel\(\);/.test(uiSource), 'boot routes to the card before the room code fallback');
ok(['challengeLinkAccept', 'challengeLinkNotNow', 'challengeLinkBack'].every(id => uiSource.includes(`onClick('${id}'`)), 'card buttons are wired');
ok(cardSource.split('\n').length <= 180, 'card file stays under 180 lines');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
