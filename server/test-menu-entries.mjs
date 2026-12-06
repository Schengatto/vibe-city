import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { readSource, readUiSource, extractTopLevel } from './render-test-kit.mjs';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const i18nSource = readSource('core/i18n.js');
const uiSource = readUiSource();

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const panelMarkup = (id, nextMarker) => {
  const start = html.indexOf(`<div id="${id}"`);
  return start < 0 ? '' : html.slice(start, html.indexOf(nextMarker, start));
};
const idsInOrder = markup => [...markup.matchAll(/<button id="([^"]+)"/g)].map(match => match[1]);

console.log('1) the home holds five entries');
{
  const home = panelMarkup('menuPanel', '<div id="renameSheet"');
  const bigButtons = [...home.matchAll(/<button id="([^"]+)" class="big[^"]*"/g)].map(match => match[1]);
  ok(bigButtons.join() === 'profileBtn,playBtn,mpBtn,boardBtn,settingsBtn', 'Profile, Singleplayer, Multiplayer, Hall of Fame, Settings in order (got ' + bigButtons.join() + ')');
  ok(idsInOrder(home).join() === 'renameBtn,profileBtn,playBtn,mpBtn,boardBtn,settingsBtn', 'nothing but the rename pencil sits next to the five entries');
  ok(/id="playBtn" class="big primary"/.test(home), 'Singleplayer stays the primary call to action');
  ok(/<button id="profileBtn" class="big secondary profile-card">\s*<span class="big-t" data-i18n="menu\.profile">/.test(home), 'Profile entry is a button that keeps its label');
  ok(['profileEntryBadge', 'profileEntryFill', 'profileEntryXp'].every(id => home.includes(`id="${id}"`)), 'Profile entry holds the rank badge, the XP bar and the XP numbers');
  ok(/<button id="boardBtn" class="big secondary">\s*<span class="big-t" data-i18n="menu\.board">[^<]*<\/span>\s*<span class="big-s" data-i18n="menu\.boardSub">/.test(home), 'Hall of Fame entry with label and subtitle');
  ok(/function showMenu\(\) \{[^}]*renderMenuRank\(\);\s*renderProfileEntry\(\);/.test(uiSource), 'showMenu renders the Profile entry');
  ok(['menuRank', 'todayStrip', 'achBtn', 'challengeBtn', 'howtoBtn', 'installBtn', 'moreBtn', 'menuMore'].every(id => !home.includes(`id="${id}"`)), 'progress, today strip, challenge, help and More entries left the home');
}

console.log('2) the profile hub');
{
  const hub = panelMarkup('profileHubPanel', '<div id="mpPanel"');
  ok(hub.length > 0 && /PANELS = \[[^\]]*'profileHubPanel'/.test(uiSource), '#profileHubPanel exists and is in PANELS');
  const order = ['id="profileHubBack"', 'id="menuRank"', 'id="todayStrip"', 'id="achBtn"'].map(needle => hub.indexOf(needle));
  ok(order.every((position, index) => position > 0 && (index === 0 || position > order[index - 1])), 'back, rank card, today strip, achievements in order');
  ok(!hub.includes('id="boardBtn"'), 'the hall of fame left the profile hub');
  ok(hub.includes('data-i18n="menu.profile"'), 'the hub title is the Profile label');
}

console.log('3) moved entries');
{
  const spHub = panelMarkup('spHubPanel', '<!-- Single-player');
  ok(spHub.includes('id="challengeBtn" class="hub-card"') && spHub.includes('id="challengeBtnTime"'), 'daily challenge card with its countdown sits in the singleplayer hub');
  const settings = panelMarkup('settingsPanel', '<div id="boardPanel"');
  ok(/<div class="set-links">\s*<button id="howtoBtn"[^]*<button id="installBtn"[^>]*class="btn-quiet hidden"/.test(settings), 'settings holds how to play and the hidden install button');
}

console.log('4) navigation');
{
  const wiring = [
    "onClick('profileBtn', openProfileHub);",
    "onClick('profileHubBack', showMenu);",
    "onClick('boardBack', showMenu);",
    "onClick('howtoBack', () => showPanel('settingsPanel'));",
    "onClick('challengeBack', openSpHub);",
  ];
  for (const line of wiring) ok(uiSource.includes(line), line);
  ok(readSource('achievements/achievements-panel-view.js').includes("onClick('achBack', openProfileHub);"), "onClick('achBack', openProfileHub);");
  ok(/function careerPanelClose\(\) \{[^}]*openProfileHub\(\);/.test(readSource('ui/career-panel.js')), 'closing the career screen returns to the profile hub');
}

console.log('5) openProfileHub and the career dot');
{
  const calls = [];
  const classes = { menuRank: new Set(), profileBtn: new Set() };
  const element = id => ({
    classList: { toggle: (name, on) => (on ? classes[id].add(name) : classes[id].delete(name)) },
    setAttribute() {},
    removeAttribute() {},
  });
  const context = vm.createContext({
    calls,
    dotVisible: true,
    $: selector => (classes[selector.slice(1)] ? element(selector.slice(1)) : null),
    t: key => key,
    careerDotVisible: () => context.dotVisible,
    careerPanelSeenLoad: () => ({}),
    careerPanelProgress: () => ({}),
    renderMenuRank: () => calls.push('rank'),
    renderTodayStrip: () => calls.push('today'),
    showPanel: id => calls.push('show:' + id),
  });
  vm.runInContext(extractTopLevel(readSource('ui/ui-menu.js'), 'openProfileHub'), context);
  vm.runInContext(extractTopLevel(readSource('ui/career-panel-dot.js'), 'renderCareerDot'), context);
  vm.runInContext(extractTopLevel(readSource('ui/career-panel-dot.js'), 'careerDotApply'), context);
  vm.runInContext('openProfileHub()', context);
  ok(calls.join() === 'rank,today,show:profileHubPanel', 'renders the rank and the today strip before showing the hub (got ' + calls.join() + ')');
  ok(classes.menuRank.has('has-dot') && classes.profileBtn.has('has-dot'), 'the career dot shows on the rank card and on the Profile entry');
  context.dotVisible = false;
  vm.runInContext('renderCareerDot()', context);
  ok(!classes.menuRank.has('has-dot') && !classes.profileBtn.has('has-dot'), 'the dot clears on both');
}

console.log('6) i18n');
{
  const keys = ['menu.profile', 'menu.boardSub', 'menu.settingsSub', 'profile.achSub', 'profile.xp'];
  for (const key of keys) ok((i18nSource.match(new RegExp(`'${key.replace('.', '\\.')}':`, 'g')) || []).length === 2, `${key} in Italian and English`);
  ok(i18nSource.includes("'menu.profile': 'Profilo'") && i18nSource.includes("'menu.profile': 'Profile'"), 'Profile label');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
