import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUiSource } from './render-test-kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext({});
vm.runInContext(`
  function makeElement() {
    const classes = new Set();
    return {
      title: '', style: {}, children: [], ownText: '',
      get className() { return [...classes].join(' '); },
      set className(value) { classes.clear(); for (const name of String(value).split(/\\s+/).filter(Boolean)) classes.add(name); },
      classList: {
        add: name => classes.add(name),
        remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle(name, force) { const on = force === undefined ? !classes.has(name) : force; if (on) classes.add(name); else classes.delete(name); return on; },
      },
      get textContent() { return this.ownText + this.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); },
      set textContent(value) { this.ownText = String(value); this.children = []; },
      appendChild(child) { this.children.push(child); return child; },
      replaceChildren(...nodes) { this.ownText = ''; this.children = nodes; },
    };
  }
  var document = { createElement: () => makeElement() };
  var elements = {};
  function resetElements() {
    elements = {};
    for (const id of ['menuRankBadge', 'menuRankFill', 'menuRankXp', 'runResultXp', 'goXp']) elements[id] = makeElement();
    elements.runResultXp.classList.add('hidden');
    elements.goXp.classList.add('hidden');
  }
  function $(selector) { return elements[selector.slice(1)] || null; }
  var storeData = {};
  var store = {
    get(key, fallback) { return Object.prototype.hasOwnProperty.call(storeData, key) ? JSON.parse(storeData[key]) : fallback; },
    set(key, value) { storeData[key] = JSON.stringify(value); },
  };
  function toast() {}
  var sfx = { coin() {} };
  var gameEvents = {
    handlers: {},
    on(type, handler) { (this.handlers[type] || (this.handlers[type] = [])).push(handler); },
    emit(type, payload) { for (const handler of this.handlers[type] || []) handler(payload); },
  };
`, context);
vm.runInContext(read('js/core/i18n.js'), context, { filename: 'core/i18n.js' });
vm.runInContext(read('js/ui/rank.js'), context, { filename: 'ui/rank.js' });
vm.runInContext(read('js/missions/career.js'), context, { filename: 'missions/career.js' });

const exec = source => vm.runInContext(source, context);
const run = expr => JSON.parse(exec(`JSON.stringify((() => { const value = (${expr}); return value === undefined ? null : value; })())`));
const reset = (xp = null, lang = 'en') => exec(`
  storeData = {}; lastRunXp = 0; LANG = '${lang}'; resetElements();
  ${xp === null ? '' : `store.set('careerXp', { v: 1, xp: ${xp} });`}
`);
const badge = (level, compact) => run(`(() => { const el = rankBadgeEl(${level}, { compact: ${compact} }); return { className: el.className, text: el.textContent, title: el.title }; })()`);

console.log('1) badge class and text');
const expected = {
  en: { 0: ['Rookie I', 'ROK I'], 4: ['Runner II', 'RUN II'], 23: ['Legend III', 'LGD III'] },
  it: { 0: ['Recluta I', 'REC I'], 4: ['Corridore II', 'COR II'], 23: ['Leggenda III', 'LEG III'] },
};
const tierClass = { 0: 'rankBadge rank-t0', 4: 'rankBadge rank-t1', 23: 'rankBadge rank-t7' };
for (const lang of ['en', 'it']) {
  reset(null, lang);
  for (const level of [0, 4, 23]) {
    const full = badge(level, false), compact = badge(level, true);
    ok(full.className === tierClass[level] && compact.className === tierClass[level], `${lang} level ${level} class ${tierClass[level]}`);
    ok(full.text === expected[lang][level][0], `${lang} level ${level} full text ${expected[lang][level][0]}`);
    ok(compact.text === expected[lang][level][1], `${lang} level ${level} compact text ${expected[lang][level][1]}`);
  }
}
reset();
ok(run(`rankBadgeEl(4).className`) === 'rankBadge rank-t1' && run(`rankBadgeEl(4).textContent`) === 'Runner II', 'options default to the full badge');

console.log('1b) every tier and sub-level');
const tierNames = {
  en: ['Rookie', 'Runner', 'Driver', 'Pro', 'Veteran', 'Ace', 'Elite', 'Legend'],
  it: ['Recluta', 'Corridore', 'Pilota', 'Pro', 'Veterano', 'Asso', 'Élite', 'Leggenda'],
};
const tierAbbreviations = {
  en: ['ROK', 'RUN', 'DRV', 'PRO', 'VET', 'ACE', 'ELT', 'LGD'],
  it: ['REC', 'COR', 'PIL', 'PRO', 'VET', 'ASS', 'ÉLI', 'LEG'],
};
const romanSubLevels = ['I', 'II', 'III'];
for (const lang of ['en', 'it']) {
  reset(null, lang);
  const seenClasses = new Set();
  for (let level = 0; level <= 23; level++) {
    const tierIndex = Math.floor(level / 3), roman = romanSubLevels[level % 3];
    const full = badge(level, false), compact = badge(level, true);
    seenClasses.add(full.className);
    ok(full.className === `rankBadge rank-t${tierIndex}` && compact.className === full.className, `${lang} level ${level} class rank-t${tierIndex}`);
    ok(full.text === `${tierNames[lang][tierIndex]} ${roman}`, `${lang} level ${level} full text`);
    ok(compact.text === `${tierAbbreviations[lang][tierIndex]} ${roman}`, `${lang} level ${level} compact text`);
  }
  ok(seenClasses.size === 8, `${lang} the 24 levels use 8 distinct tier classes`);
}

console.log('2) tooltip');
reset(1500);
ok(badge(5, false).title === '1,500 XP, next at 2,100', 'tooltip shows career xp and the next level start');
reset(1500, 'it');
ok(badge(5, true).title === '1,500 XP, prossimo a 2,100', 'italian tooltip');
reset(27600);
ok(badge(23, false).title === '27,600 XP', 'max level tooltip shows only the xp');

console.log('3) renderRunXp');
reset(1500);
exec(`renderRunXp(0, 4)`);
ok(run(`elements.runResultXp.classList.contains('hidden')`), '0 xp keeps the run result line hidden');
exec(`renderRunXp(85, 4)`);
ok(!run(`elements.runResultXp.classList.contains('hidden')`), 'positive xp shows the run result line');
ok(run(`elements.runResultXp.textContent`) === '+85 XP RUN II', 'run result line reads +N XP with a compact badge');
ok(run(`elements.runResultXp.children[1].className`) === 'rankBadge rank-t1', 'run result badge carries the tier class');
exec(`renderRunXp(0, 4)`);
ok(run(`elements.runResultXp.classList.contains('hidden')`), 'a later 0 xp hides the line again');
exec(`renderRunXp(1234, undefined, 'goXp')`);
ok(!run(`elements.goXp.classList.contains('hidden')`) && run(`elements.goXp.textContent`) === '+1,234 XP RUN III', 'targetId fills goXp, level defaults to the current rank');
ok(run(`elements.runResultXp.classList.contains('hidden')`), 'targetId leaves the run result line alone');
exec(`renderRunXp(0, 0, 'goXp')`);
ok(run(`elements.goXp.classList.contains('hidden')`), '0 xp hides goXp');
reset();
exec(`gameEvents.emit('run:start', {}); gameEvents.emit('job:complete', { job: 'taxi', pay: 120, tip: 3 }); gameEvents.emit('run:end', { mode: 'daily', complete: true, medal: 'gold', newBest: true })`);
ok(run(`elements.runResultXp.textContent`) === '+' + run('lastRunXp.toLocaleString("en-US")') + ' XP ' + run('rankBadgeEl(currentRankLevel(), { compact: true }).textContent') && !run(`elements.runResultXp.classList.contains('hidden')`), 'run:end fills the run result line with the run total');

console.log('4) renderMenuRank');
reset(1800);
exec('renderMenuRank()');
ok(run(`elements.menuRankFill.style.width`) === '50%', 'bar fill width follows the level progress');
ok(run(`elements.menuRankXp.textContent`) === '300 / 600', 'xp text shows xpInto / xpNext');
ok(run(`elements.menuRankBadge.children[0].textContent`) === 'Runner III' && run(`elements.menuRankBadge.children.length`) === 1, 'menu card holds one full badge');
reset(27600);
exec('renderMenuRank()');
ok(run(`elements.menuRankFill.style.width`) === '100%' && run(`elements.menuRankXp.textContent`) === '27,600 XP', 'max level shows a full bar and only the xp total');
reset(1800);
exec('awardXp(300)');
ok(run(`elements.menuRankXp.textContent`) === '0 / 700' && run(`elements.menuRankBadge.children[0].textContent`) === 'Driver I', 'awardXp re-renders the menu card');
exec('elements = {}');
ok(run('awardXp(10).gained') === 10, 'awardXp works without the menu card in the page');

console.log('4b) formatXp');
const xpSamples = [0, 7, 999, 1000, 1234, 27600, 999999, 1000000, 123456789, -1234, '4500', Number.MAX_SAFE_INTEGER, 1234.5, 2 ** 60];
const xpMismatch = xpSamples.find(xp => run(`formatXp(${JSON.stringify(xp)})`) !== Number(xp).toLocaleString('en-US'));
ok(xpMismatch === undefined, 'formatXp matches toLocaleString en-US' + (xpMismatch === undefined ? '' : ': ' + xpMismatch));
ok(/Number\.isSafeInteger\(value\)\) return value\.toLocaleString/.test(read('js/missions/career.js')), 'formatXp groups safe integers without toLocaleString, whose first call pays the ICU init');

console.log('5) source guards');
const career = read('js/missions/career.js');
ok(!career.includes('innerHTML'), 'career.js never uses innerHTML');
ok(!career.includes("typeof renderMenuRank") && !career.includes("typeof renderRunXp"), 'career.js calls its render functions directly');
const html = read('index.html');
const profileHub = html.slice(html.indexOf('<div id="profileHubPanel"'), html.indexOf('<div class="hub-list">', html.indexOf('<div id="profileHubPanel"')));
ok(profileHub.includes('<div id="menuRank" role="button" tabindex="0"') && profileHub.indexOf('id="profileHubBack"') < profileHub.indexOf('id="menuRank"'), 'menuRank sits in the profile hub, after its header and before the cards');
ok(html.includes('<div id="runResultXp" class="hidden"></div>') && html.indexOf('id="runResultMedal"') < html.indexOf('id="runResultXp"'), 'runResultXp follows runResultMedal');
ok(html.includes('<div id="goXp" class="hidden"></div>') && html.indexOf('id="goRank"') < html.indexOf('id="goXp"'), 'goXp follows goRank');
const menuRankBlock = html.slice(html.indexOf('<div id="menuRank"'), html.indexOf('<div class="hub-list">', html.indexOf('<div id="menuRank"')));
ok(menuRankBlock.includes('data-i18n="rank.title"') && !menuRankBlock.includes('data-i18n-html'), 'menu card heading uses data-i18n, never data-i18n-html');
const ui = readUiSource();
ok(/function showMenu\(\) \{[\s\S]*?renderMenuRank\(\);[\s\S]*?\n\}/.test(ui), 'showMenu renders the menu rank');
const endGameBody = ui.slice(ui.indexOf('function endGame('), ui.indexOf('function startMatch('));
ok(endGameBody.includes('matchXp = awardMatchXp(') && endGameBody.includes("renderRunXp(matchXp.gained, matchXp.level, 'goXp')"), 'endGame fills goXp from the match award');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
