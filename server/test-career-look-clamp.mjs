import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { extractTopLevel, readNetSource } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const { clampLook } = require('./player-fields.js');
const { SHIRTS } = require('./server-config.js');
const { CAREER_TITLES } = require('../js/missions/career-rewards.js');
const emptyLook = { shirt: null, title: null };

console.log('clampLook_rejects_hostile');
const hostileLooks = [
  ['string shirt', { shirt: '3', title: null }, null],
  ['fractional shirt', { shirt: 3.5, title: null }, null],
  ['negative shirt', { shirt: -1, title: null }, null],
  ['shirt equal to SHIRTS', { shirt: SHIRTS, title: null }, null],
  ['empty object', {}, null],
  ['null', null, null],
  ['undefined', undefined, null],
  ['array', [5, 'jobs'], null],
  ['string', 'jobs', null],
  ['number', 7, null],
  ['proto title', { shirt: 1, title: '__proto__' }, 1],
  ['constructor title', { shirt: 1, title: 'constructor' }, 1],
  ['id form title', { shirt: 1, title: 'title:jobs' }, 1],
  ['huge title', { shirt: 1, title: 'x'.repeat(1e4) }, 1],
  ['unknown title', { shirt: 1, title: 'nope' }, 1],
  ['object title', { shirt: 1, title: { toString: () => 'jobs' } }, 1],
  ['inherited fields', Object.create({ shirt: 4, title: 'jobs' }), null],
];
for (const [label, value, expectedShirt] of hostileLooks) {
  const look = clampLook(value);
  ok(look.title === null && look.shirt === expectedShirt, `${label} -> title null, shirt ${expectedShirt}`);
}
ok(JSON.stringify(clampLook(JSON.parse('{"__proto__":{"shirt":4,"title":"jobs"}}'))) === JSON.stringify(emptyLook), 'JSON __proto__ key grants nothing');
ok(clampLook({ shirt: 0, title: 'jobs' }).shirt === 0 && clampLook({ shirt: SHIRTS - 1, title: null }).shirt === SHIRTS - 1, 'shirt bounds 0 and SHIRTS-1 accepted');
ok(CAREER_TITLES.every(title => clampLook({ shirt: 2, title: title.name }).title === title.name), 'every career title name is accepted');
ok(SHIRTS === 12, 'server SHIRTS is 12');

console.log('client ghost, hello and ladder');
const netSource = readNetSource();
const clientContext = vm.createContext({});
vm.runInContext(`
  var storeData = {};
  var store = {
    get(key, fallback) { return Object.prototype.hasOwnProperty.call(storeData, key) ? JSON.parse(storeData[key]) : fallback; },
    set(key, value) { storeData[key] = JSON.stringify(value); },
  };
  function t(key) { return key; }
  var usingTouch = false;
  var window = { LC_BUILD: 'b1' };
  var CITY_GEN_VERSION = 2;
  var player = { x: 0, y: 0 };
  var currentLookValue = { shirt: 6, title: 'jobs' };
  function currentRankLevel() { return 3; }
  function makeElement(tag) {
    return { tag, className: '', ownText: '', children: [],
      set textContent(value) { this.ownText = String(value); },
      get textContent() { return this.ownText; },
      appendChild(child) { this.children.push(child); return child; } };
  }
  var document = { createElement: makeElement };
`, clientContext);
vm.runInContext(read('js/ui/rank.js'), clientContext);
vm.runInContext(['NET_SHIRTS', 'netRankLevel', 'makeGhost', 'netClientInfo', 'ladderOwnTitle', 'ladderTitleNode']
  .map(name => extractTopLevel(netSource, name)).join('\n'), clientContext);
const client = code => vm.runInContext(code, clientContext);
ok(client('netClientInfo().look === undefined'), 'hello has no look when currentLook is absent');
client(`function currentLook() { return currentLookValue; }`);
ok(JSON.stringify(client('netClientInfo().look')) === '{"shirt":6,"title":"jobs"}', 'hello carries currentLook()');
ok(client(`makeGhost('p2', 'Bob', 1).title`) === null, 'makeGhost title defaults to null');
ok(client(`makeGhost('p2', 'Bob', 1, 4, 'jobs').title`) === 'jobs', 'makeGhost keeps the title');
ok(client(`makeGhost('p2', 'Bob', 1, 4, { x: 1 }).title`) === null, 'makeGhost drops a non-string title');
ok(/makeGhost\(pv\.id, pv\.name, pv\.sh\)/.test(netSource), 'snapshot ghosts keep the old signature');
ok(client('ladderOwnTitle()') === 'jobs', 'own ladder title comes from currentLook()');
ok(client(`ladderTitleNode({ title: 'jobs' })`) === null, 'no title node without lookTitleLabel');
client(`function lookTitleLabel(name) { return name ? '<b>' + name + '</b>' : ''; }`);
const titleNode = client(`ladderTitleNode({ title: 'jobs' })`);
ok(titleNode && titleNode.ownText === '<b>jobs</b>' && titleNode.className === 'ladder-title', 'title node uses textContent');
ok(client(`ladderTitleNode({ title: null })`) === null, 'no title node for a player without a title');
const ladderSource = read('js/net/net-hud.js');
ok(!/ladderTitleNode[\s\S]{0,400}innerHTML/.test(ladderSource), 'title rendering never uses innerHTML');

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
