import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readSource } from './render-test-kit.mjs';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const i18nSource = readSource('core/i18n.js');
const { pendingSettingsKeys } = createRequire(import.meta.url)('../js/ui/menu-kit.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const NOW = Date.UTC(2026, 11, 5, 12);
const NEXT_DAY = NOW + 86_400_000;
const PAGE_ORIGIN = 'https://vibecity.example';
const UUID = '123e4567-e89b-42d3-a456-426614174000';

function makeWorld({ apiBase = PAGE_ORIGIN, origin = PAGE_ORIGIN, uuid = true } = {}) {
  const storage = new Map();
  const beacons = [];
  const fetches = [];
  const navigator = { doNotTrack: null, sendBeacon: (url, blob) => { beacons.push({ url, blob }); return true; } };
  const context = vm.createContext({
    URL, Blob, JSON, Date,
    navigator,
    location: { origin },
    store: { get: (key, fallback) => storage.has(key) ? storage.get(key) : fallback, set: (key, value) => storage.set(key, value) },
    careerDayId: ms => new Date(ms).toISOString().slice(0, 10),
    runApiBase: () => apiBase,
    LANG: 'it',
    isTouchDevice: true,
    fetch: (url, options) => { fetches.push({ url, options }); return Promise.resolve(); },
  });
  if (uuid) context.crypto = { randomUUID: () => UUID };
  vm.runInContext(readSource('core/stats-beacon.js'), context);
  return { context, storage, beacons, fetches, navigator };
}

const functionBody = (source, name) => {
  const start = source.indexOf('function ' + name + '(');
  return start < 0 ? '' : source.slice(start, source.indexOf('\n}', start));
};

{
  const world = makeWorld();
  ok(world.context.statsTrack('visit', NOW) === true, 'first visit is sent');
  ok(world.beacons.length === 1 && world.beacons[0].url === PAGE_ORIGIN + '/stats/event', 'one beacon to /stats/event');
  const body = JSON.parse(await world.beacons[0].blob.text());
  ok(world.beacons[0].blob.type === 'application/json', 'beacon is JSON');
  ok(JSON.stringify(body) === JSON.stringify({ id: UUID, day0: '2026-12-05', event: 'visit', lang: 'it', touch: true }), 'payload has exactly id, day0, event, lang, touch');
  ok(world.context.statsTrack('visit', NOW) === false, 'same event twice in a day is not resent');
  ok(world.context.statsTrack('match_start', NOW) === true, 'another event the same day is sent');
  ok(world.context.statsTrack('visit', NEXT_DAY) === true, 'next day sends again');
  const nextBody = JSON.parse(await world.beacons[2].blob.text());
  ok(nextBody.id === UUID && nextBody.day0 === '2026-12-05', 'next day keeps the id and the original day0');
  ok(world.context.statsTrack('click', NOW) === false, 'unknown event is rejected');
}

{
  const world = makeWorld();
  world.storage.set('statsOff', true);
  ok(world.context.statsSendingOn() === false, 'statsOff turns sending off');
  ok(world.context.statsTrack('visit', NOW) === false && world.beacons.length === 0, 'opt-out sends nothing');
}

{
  const world = makeWorld();
  world.navigator.doNotTrack = '1';
  ok(world.context.statsSendingOn() === false, 'Do Not Track turns sending off');
  ok(world.context.statsTrack('visit', NOW) === false && world.beacons.length === 0, 'Do Not Track sends nothing');
  ok(!world.storage.has('statsInstall'), 'Do Not Track creates no install id');
}

{
  const world = makeWorld({ uuid: false });
  ok(world.context.statsInstall(NOW) === null, 'no randomUUID gives no install');
  ok(world.context.statsTrack('visit', NOW) === false && world.beacons.length === 0, 'no randomUUID sends nothing');
}

{
  const world = makeWorld({ apiBase: null });
  ok(world.context.statsTrack('visit', NOW) === false && world.beacons.length === 0 && world.fetches.length === 0, 'no api base sends nothing');
}

{
  const world = makeWorld({ apiBase: 'http://localhost:8787', origin: 'http://localhost:8080' });
  ok(world.context.statsTrack('visit', NOW) === true, 'cross-origin event is sent');
  ok(world.beacons.length === 0, 'cross-origin does not use sendBeacon');
  const [call] = world.fetches;
  ok(call && call.url === 'http://localhost:8787/stats/event', 'cross-origin posts to the api base');
  ok(call.options.keepalive === true && call.options.method === 'POST' && call.options.headers['content-type'] === 'application/json', 'cross-origin fetch is keepalive JSON');
}

{
  const nameSource = readSource('ui/ui-name.js');
  const matchSource = readSource('ui/ui-match.js');
  ok(functionBody(nameSource, 'confirmName').includes("statsTrack('name_set')"), 'confirmName tracks name_set');
  ok(functionBody(matchSource, 'startMatch').includes("statsTrack('match_start')"), 'startMatch tracks match_start');
  ok(functionBody(matchSource, 'endGame').includes("statsTrack('run_end')"), 'endGame tracks run_end');
  const at = needle => html.indexOf(`<script src="${needle}"></script>`);
  ok(at('js/core/stats-beacon.js') > at('js/runs/run-client.js') && at('js/runs/run-client.js') > 0, 'stats-beacon.js loads after run-client.js');
  ok(at('js/ui/stats-hooks.js') > at('js/ui/ui-startup.js') && at('js/ui/ui-startup.js') > 0, 'stats-hooks.js loads after ui-startup.js');
  const panel = id => html.slice(html.indexOf(`id="${id}"`), html.indexOf('<!-- /' + id + ' -->') > 0 ? html.indexOf('<!-- /' + id + ' -->') : undefined);
  ok(html.slice(html.indexOf('id="settingsPanel"'), html.indexOf('id="howtoPanel"')).includes('data-input="setStats"'), 'settings panel has the stats switch');
  ok(panel('howtoPanel').includes('data-i18n="howto.privacy"'), 'how to play panel has the privacy line');
}

{
  const hints = [...i18nSource.matchAll(/'set\.statsHint': '([^']*)'/g)].map(match => match[1]);
  ok(hints[0] === 'Conteggi di gioco anonimi, nessun dato personale.', 'IT set.statsHint copy');
  ok(hints[1] === 'Anonymous play counts, no personal data.', 'EN set.statsHint copy');
}

{
  const saved = { name: 'A', lang: 'it', audio: 'on', music: 'on', stats: 'on' };
  ok(pendingSettingsKeys(saved, { ...saved, stats: 'off' }).includes('set.pendingStats'), 'changing stats marks a pending setting');
  ok(pendingSettingsKeys(saved, saved).length === 0, 'unchanged settings have nothing pending');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
