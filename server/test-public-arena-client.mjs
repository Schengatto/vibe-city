import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { readUiSource, readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const arenaEntry = (overrides = {}) => ({ code: 'PARENA', title: 'Arena', players: 2, max: 6, leftSec: null, hostRttMs: null, alwaysOn: true, ...overrides });
const otherRoom = { code: 'MAB123', title: 'Mine', players: 3, max: 8, leftSec: 400, hostRttMs: 20 };

function createClient({ roomCode = 'X12345', storedArenaCode = null } = {}) {
  const storage = new Map([['publicArenaCode', storedArenaCode]]);
  const element = () => ({ hidden: false, disabled: false, textContent: '', classes: new Set(),
    classList: { toggle(name, on) { if (on) this.owner.classes.add(name); else this.owner.classes.delete(name); } } });
  const elements = { '#mpArenaBtn': element(), '#mpArenaCount': element(), '#mpArenaTime': element(), '#goNextRound': element() };
  for (const el of Object.values(elements)) el.classList.owner = el;
  const calls = { joined: [], reloaded: 0 };
  const context = {
    $: selector => elements[selector] || null,
    t: (key, params) => '<' + key + (params ? ' ' + Object.values(params).join(' ') : '') + '>',
    store: { get: (key, fallback) => storage.has(key) ? storage.get(key) : fallback, set: (key, value) => storage.set(key, value) },
    location: { hash: '', reload: () => { calls.reloaded++; } },
    ROOM_CODE: roomCode,
    joinPublicGame: code => calls.joined.push(code),
  };
  vm.runInNewContext(readSource('ui/public-games.js') + '\n' + readSource('arena/public-arena.js') +
    '\nthis.api = { findPublicArena, publicArenaButtonState, isPublicArenaRound, renderPublicArenaButton, joinPublicArena,' +
    ' renderNextRoundButton, playNextArenaRound };', context);
  return { api: context.api, elements, storage, calls, location: context.location };
}

console.log('1) arena entry lookup and button state');
const { api } = createClient();
ok(api.findPublicArena([otherRoom, arenaEntry()]).code === 'PARENA', 'finds the alwaysOn entry anywhere in the list');
ok(api.findPublicArena([otherRoom]) === null && api.findPublicArena([]) === null, 'null without an alwaysOn entry');
ok(api.findPublicArena([{ ...otherRoom, alwaysOn: 'yes' }]) === null, 'only a strict alwaysOn:true counts');
const loading = api.publicArenaButtonState(null, false);
ok(!loading.hidden && loading.disabled && loading.countText === '…', 'before the first answer: visible, disabled, placeholder count');
ok(api.publicArenaButtonState(null, true).hidden, 'answered without an arena: hidden');
const open = api.publicArenaButtonState(arenaEntry({ players: 0 }), true);
ok(!open.hidden && !open.disabled && !open.full && open.countText === '0/6', 'empty arena: enabled, 0/6');
const full = api.publicArenaButtonState(arenaEntry({ players: 6 }), true);
ok(full.disabled && full.full && full.countText === '6/6', 'full arena: disabled, 6/6');
ok(open.countLabel === '<pub.arenaPlayers 0/6>' && full.countLabel === '<pub.full> · <pub.arenaPlayers 6/6>', 'count label names the players and says Full when full');
ok(loading.countLabel === '…' && loading.roundText === '', 'no arena yet: placeholder count, no round time');
ok(open.roundText === '<pub.arenaWaiting>', 'idle arena (leftSec null) says it is waiting for players');
const running = api.publicArenaButtonState(arenaEntry({ leftSec: 754 }), true, 4);
ok(running.roundText === '<pub.endsIn 12:30>', 'running round shows its time left, ticking with the seconds since the fetch');
ok(api.publicArenaButtonState(arenaEntry({ leftSec: 3 }), true, 10).roundText === '<pub.endsIn 00:00>', 'round time never goes negative');

console.log('2) round-end detection');
ok(api.isPublicArenaRound('PARENA', 'PARENA', 'time'), 'arena round that ran out of time');
ok(!api.isPublicArenaRound('PARENA', 'PARENA', 'quit'), 'not after a voluntary quit');
ok(!api.isPublicArenaRound('MAB123', 'PARENA', 'time'), 'not in another room');
ok(!api.isPublicArenaRound('PARENA', null, 'time'), 'not when the arena code was never seen');

console.log('3) multiplayer panel button');
const panel = createClient();
panel.api.renderPublicArenaButton([], false);
ok(!panel.elements['#mpArenaBtn'].classes.has('hidden') && panel.elements['#mpArenaBtn'].disabled, 'loading: shown and disabled');
panel.api.joinPublicArena();
ok(panel.calls.joined.length === 0, 'no join before the arena code is known');
panel.api.renderPublicArenaButton([arenaEntry({ players: 3 })], true);
ok(!panel.elements['#mpArenaBtn'].disabled && panel.elements['#mpArenaCount'].textContent === '<pub.arenaPlayers 3/6>', 'live count 3/6 players, enabled');
ok(panel.elements['#mpArenaTime'].textContent === '<pub.arenaWaiting>' && !panel.elements['#mpArenaTime'].classes.has('hidden'), 'idle arena: the round line says waiting');
panel.api.renderPublicArenaButton([arenaEntry({ players: 3, leftSec: 125 })], true, 5);
ok(panel.elements['#mpArenaTime'].textContent === '<pub.endsIn 02:00>', 'running round: the button shows the time left');
ok(panel.storage.get('publicArenaCode') === 'PARENA', 'remembers the arena code read from /rooms');
panel.api.joinPublicArena();
ok(panel.calls.joined.join() === 'PARENA', 'one click joins through the existing flow with the code from /rooms');
panel.api.renderPublicArenaButton([arenaEntry({ code: 'PARENB', players: 6 })], true);
ok(panel.elements['#mpArenaBtn'].disabled && panel.elements['#mpArenaBtn'].classes.has('full'), 'full: disabled with the full style');
ok(panel.elements['#mpArenaCount'].textContent === '<pub.full> · <pub.arenaPlayers 6/6>', 'full: count says Full');
ok(panel.storage.get('publicArenaCode') === 'PARENB', 'a changed arena code is remembered');
panel.api.renderPublicArenaButton([otherRoom], true);
ok(panel.elements['#mpArenaBtn'].classes.has('hidden'), 'no arena on the server: hidden');

console.log('4) next round on the results screen');
const arenaResults = createClient({ roomCode: 'PARENA', storedArenaCode: 'PARENA' });
arenaResults.api.renderNextRoundButton('time');
ok(!arenaResults.elements['#goNextRound'].classes.has('hidden'), 'shown at the end of an arena round');
arenaResults.api.renderNextRoundButton('quit');
ok(arenaResults.elements['#goNextRound'].classes.has('hidden'), 'hidden after quitting');
const otherResults = createClient({ roomCode: 'MAB123', storedArenaCode: 'PARENA' });
otherResults.api.renderNextRoundButton('time');
ok(otherResults.elements['#goNextRound'].classes.has('hidden'), 'hidden in other rooms');
arenaResults.api.playNextArenaRound();
const intent = arenaResults.storage.get('joinIntent');
ok(intent && intent.code === 'PARENA' && intent.auto === true && intent.pass === '' && !('token' in intent), 'next round stores a fresh auto-join intent, no token');
ok(arenaResults.location.hash === 'room=PARENA' && arenaResults.calls.reloaded === 1, 'next round reloads into the arena room');

console.log('5) wiring guards');
const uiSource = readUiSource();
const indexHtml = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');
const i18nSource = readSource('core/i18n.js');
ok(indexHtml.indexOf('id="mpArenaBtn"') !== -1 && indexHtml.indexOf('id="mpArenaBtn"') < indexHtml.indexOf('id="mpPublicBtn"'), '#mpArenaBtn comes before #mpPublicBtn');
ok(indexHtml.indexOf('id="goNextRound"') !== -1 && indexHtml.indexOf('id="goNextRound"') < indexHtml.indexOf('id="backToMenu"'), '#goNextRound sits before Back to menu');
const scriptAt = name => indexHtml.indexOf(`<script src="js/${name}"></script>`);
ok(scriptAt('ui/public-games.js') < scriptAt('arena/public-arena.js') && scriptAt('arena/public-arena.js') < scriptAt('ui/ui-hud.js'), 'public-arena.js loads after public-games.js and before ui-*.js');
ok(/onClick\('mpArenaBtn', joinPublicArena\)/.test(uiSource) && /onClick\('goNextRound', playNextArenaRound\)/.test(uiSource), 'buttons are bound');
ok(/function renderPublicGames\(\) \{\n\s*renderPublicArenaButton\(/.test(uiSource), 'every public games render refreshes the arena button');
ok(/renderNextRoundButton\(reason\);\n\s*const go = \$\('#gameOver'\)/.test(uiSource), 'the multiplayer results screen decides the next-round button');
ok(/renderPublicArenaButton\(publicGamesList, [^\n]*publicGamesElapsedSec\(\)\);/.test(uiSource), 'the arena button gets the seconds since the fetch so its round time ticks');
const arenaButtonMarkup = indexHtml.slice(indexHtml.indexOf('id="mpArenaBtn"'), indexHtml.indexOf('</button>', indexHtml.indexOf('id="mpArenaBtn"')));
ok(arenaButtonMarkup.includes('id="mpArenaCount" class="hub-count"') && arenaButtonMarkup.includes('id="mpArenaTime" class="hub-round hidden"'), 'the arena button holds the player count and the round time');
ok(/#mpPanel \.arena-card \.hub-count \{[^}]*border-radius:999px;[^}]*background:var\(--vc-ink\);[^}]*font:700 20px/.test(indexHtml), 'the player count is a high-contrast pill close to the button text size');
const firstMobileBlock = indexHtml.indexOf('@media (max-width:760px)');
ok(indexHtml.indexOf('#mpPanel .arena-card .hub-count { font-size:17px; }') > indexHtml.indexOf('}', firstMobileBlock) && indexHtml.includes('#mpPanel .arena-card { flex-wrap:wrap; }'), 'mobile keeps the pill readable and lets it wrap below the label, outside the first shared 760px block');
for (const key of ['pub.arenaPlayers', 'pub.arenaWaiting', 'pub.endsIn']) ok(i18nSource.split(`'${key}':`).length === 3, `${key} exists in both languages`);
ok(!/'pub\.arenaPlayers': '[^']*👥/.test(i18nSource) && /#mpPanel \.arena-card \.hub-count::before \{[^}]*background:var\(--vc-pink\);[^}]*mask:var\(--users-icon\)/.test(indexHtml), 'the player pill draws a pink people icon instead of the dark 👥 emoji');
ok(/:is\(#spHubPanel, #mpPanel, #profileHubPanel, #settingsPanel\) \.back-arrow \{[^}]*background:var\(--vc-ink\);[^}]*border:2px solid var\(--vc-pink\)/.test(indexHtml), 'hub back arrows sit on a solid ink tile with a pink border, readable over the skyline');
for (const key of ['mp.arena', 'mp.arenaSub', 'go.nextRound']) ok(i18nSource.split(`'${key}':`).length === 3, `${key} exists in both languages`);
ok(!/turn[oi]/i.test(i18nSource.match(/'go\.nextRound': '([^']*)'/)[1]), 'Italian next-round label avoids turno/turni');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
