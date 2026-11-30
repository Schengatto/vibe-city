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
const entry = { name: 'Ace', ms: 61234, at: 1_700_000_000_000, ghost: 'AAAAAAA' };

console.log('1) store and read');
{
  const store = freshStore();
  ok(store.FILE === GHOSTS_FILE, 'GHOSTS_FILE env sets the file');
  ok(store.ghostFor('race:PHRBR2:0') === null, 'no ghost on an empty board');
  ok(store.storeGhost('race:PHRBR2:0', entry) === true, 'valid ghost stored');
  const read = store.ghostFor('race:PHRBR2:0');
  ok(JSON.stringify(read) === JSON.stringify(entry), 'stored ghost read back');
  read.name = 'Changed';
  ok(store.ghostFor('race:PHRBR2:0').name === 'Ace', 'reads return a copy');
  ok(store.storeGhost('shift:taxi:all', entry) === false, 'non-race board id refused');
  ok(store.storeGhost('race:PHRBR2:1', { ...entry, ms: NaN }) === false, 'non-finite ms refused');
  ok(store.storeGhost('race:PHRBR2:1', { ...entry, ghost: null }) === false, 'missing ghost refused');
  ok(!fs.existsSync(GHOSTS_FILE), 'save is debounced');
  store.storeGhost('race:PHRBR2:0', { ...entry, name: 'Best', ms: 60000 });
  ok(store.ghostFor('race:PHRBR2:0').name === 'Best', 'a later store replaces the ghost');
  store.flush();
  ok(readFile().ghosts['race:PHRBR2:0'].name === 'Best', 'flush writes the file');
  ok(!fs.existsSync(GHOSTS_FILE + '.tmp'), 'no temp file left behind');
  store._reset();
}

console.log('2) reload');
{
  const store = freshStore();
  ok(store.ghostFor('race:PHRBR2:0').ms === 60000, 'ghosts restored after a restart');
  store._reset();
  const stored = readFile();
  stored.ghosts['race:bad id'] = entry;
  stored.ghosts['race:MTWN42:1'] = { ...entry, at: 'yesterday' };
  stored.ghosts['race:GRNG72:2'] = { ...entry, extra: 'dropped' };
  fs.writeFileSync(GHOSTS_FILE, JSON.stringify(stored));
  const reloaded = freshStore();
  ok(reloaded.ghostFor('race:bad id') === null && reloaded.ghostFor('race:MTWN42:1') === null, 'malformed entries skipped on load');
  ok(!('extra' in reloaded.ghostFor('race:GRNG72:2')), 'unknown fields dropped on load');
  reloaded._reset();
}

console.log('3) corrupt file');
{
  fs.writeFileSync(GHOSTS_FILE, '{not json');
  const store = freshStore();
  ok(store.ghostFor('race:PHRBR2:0') === null, 'corrupt file starts empty');
  ok(!fs.existsSync(GHOSTS_FILE), 'corrupt file moved away');
  ok(fs.readdirSync(TMP).some(file => file.startsWith('ghosts.json.bad-')), 'corrupt file quarantined');
  fs.writeFileSync(GHOSTS_FILE, JSON.stringify({ v: 1, ghosts: null }));
  const shaped = freshStore();
  ok(shaped.ghostFor('race:PHRBR2:0') === null && !fs.existsSync(GHOSTS_FILE), 'unexpected shape quarantined');
  shaped._reset();
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} ok, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
