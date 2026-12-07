import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-ghost-store-'));
const GHOSTS_FILE = path.join(TMP, 'ghosts.json');
process.env.GHOSTS_FILE = GHOSTS_FILE;

const STORE_PATH = require.resolve('./ghost-store.js');
const freshStore = () => { delete require.cache[STORE_PATH]; return require(STORE_PATH); };
const readFile = () => JSON.parse(fs.readFileSync(GHOSTS_FILE, 'utf8'));
const BOARD = 'race:PHRBR2:0';
const entry = { name: 'Ace', ms: 61234, at: 1_700_000_000_000, ghost: 'AAAAAAA', splits: [300, 3674] };
const names = store => store.ghostsFor(BOARD).map(stored => stored.name).join();

console.log('1) store and read');
{
  const store = freshStore();
  ok(store.FILE === GHOSTS_FILE, 'GHOSTS_FILE env sets the file');
  ok(Array.isArray(store.ghostsFor(BOARD)) && store.ghostsFor(BOARD).length === 0, 'no ghosts on an empty board');
  ok(store.storeGhost(BOARD, 'ace', entry) === true, 'valid ghost stored');
  ok(store.storeGhost('race:PHRBR2:0:v2', 'ace', entry) === true && store.storeGhost('race:PHRBR2:0:x', 'ace', entry) === false, 'versioned race board accepted, malformed suffix refused');
  const read = store.ghostsFor(BOARD)[0];
  ok(JSON.stringify(read) === JSON.stringify(entry), 'stored ghost read back with its splits');
  read.name = 'Changed'; read.splits.push(1);
  ok(store.ghostsFor(BOARD)[0].name === 'Ace' && store.ghostsFor(BOARD)[0].splits.length === 2, 'reads return a copy');
  ok(store.storeGhost('shift:taxi:all', 'ace', entry) === false, 'non-race board id refused');
  ok(store.storeGhost(BOARD, '', entry) === false, 'empty name key refused');
  ok(store.storeGhost('race:PHRBR2:1', 'ace', { ...entry, ms: NaN }) === false, 'non-finite ms refused');
  ok(store.storeGhost('race:PHRBR2:1', 'ace', { ...entry, ghost: null }) === false, 'missing ghost refused');
  ok(store.storeGhost('race:PHRBR2:1', 'ace', { ...entry, splits: [] }) === false, 'empty splits refused');
  ok(store.storeGhost('race:PHRBR2:1', 'ace', { ...entry, splits: [1.5] }) === false, 'non-integer splits refused');
  ok(!fs.existsSync(GHOSTS_FILE), 'save is debounced');
  store.storeGhost(BOARD, 'bo', { ...entry, name: 'Bo', ms: 60000 });
  store.storeGhost(BOARD, 'cy', { ...entry, name: 'Cy', ms: 61234, at: entry.at - 1 });
  ok(names(store) === 'Bo,Cy,Ace', 'ghostsFor sorts by ms, then by the earlier time');
  store.storeGhost(BOARD, 'ace', { ...entry, name: 'ACE', ms: 59000 });
  ok(names(store) === 'ACE,Bo,Cy', 'a later store under the same key replaces that ghost');
  store.keepGhosts(BOARD, ['ace', 'bo']);
  ok(names(store) === 'ACE,Bo', 'keepGhosts drops the keys not kept');
  store.keepGhosts('race:PHRBR2:3', ['ace']);
  ok(store.ghostsFor('race:PHRBR2:3').length === 0, 'keepGhosts on an unknown board is a no-op');
  store.flush();
  const saved = readFile();
  ok(saved.v === 2 && saved.ghosts[BOARD].ace.name === 'ACE' && saved.ghosts[BOARD].bo.splits.join() === '300,3674', 'flush writes the v2 file keyed by board and name');
  ok(!fs.existsSync(GHOSTS_FILE + '.tmp'), 'no temp file left behind');
  store._reset();
}

console.log('2) reload');
{
  const store = freshStore();
  ok(names(store) === 'ACE,Bo', 'ghosts restored after a restart');
  store._reset();
  const stored = readFile();
  stored.ghosts['race:bad id'] = { ace: entry };
  stored.ghosts['race:MTWN42:1'] = { ace: { ...entry, at: 'yesterday' } };
  stored.ghosts['race:GRNG72:2'] = { ace: { ...entry, extra: 'dropped' }, bad: { ...entry, splits: null } };
  stored.ghosts['race:GRNG72:3'] = [entry];
  fs.writeFileSync(GHOSTS_FILE, JSON.stringify(stored));
  const reloaded = freshStore();
  ok(reloaded.ghostsFor('race:bad id').length === 0 && reloaded.ghostsFor('race:MTWN42:1').length === 0, 'malformed entries skipped on load');
  const kept = reloaded.ghostsFor('race:GRNG72:2');
  ok(kept.length === 1 && !('extra' in kept[0]), 'unknown fields dropped and entries without splits skipped on load');
  ok(reloaded.ghostsFor('race:GRNG72:3').length === 0, 'a board that is not an object is skipped');
  reloaded._reset();
}

console.log('3) old and corrupt files');
{
  fs.writeFileSync(GHOSTS_FILE, JSON.stringify({ v: 1, ghosts: { [BOARD]: { name: 'Old', ms: 1000, at: 1, ghost: 'AAAAAAA' } } }));
  const old = freshStore();
  ok(old.ghostsFor(BOARD).length === 0, 'a v1 file starts empty');
  ok(fs.existsSync(GHOSTS_FILE), 'a v1 file is not quarantined');
  old._reset();
  fs.writeFileSync(GHOSTS_FILE, '{not json');
  const store = freshStore();
  ok(store.ghostsFor(BOARD).length === 0, 'corrupt file starts empty');
  ok(!fs.existsSync(GHOSTS_FILE), 'corrupt file moved away');
  ok(fs.readdirSync(TMP).some(file => file.startsWith('ghosts.json.bad-')), 'corrupt file quarantined');
  fs.writeFileSync(GHOSTS_FILE, JSON.stringify({ v: 2, ghosts: null }));
  const shaped = freshStore();
  ok(shaped.ghostsFor(BOARD).length === 0 && !fs.existsSync(GHOSTS_FILE), 'unexpected shape quarantined');
  shaped._reset();
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} ok, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
