import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const i18nSource = fs.readFileSync(path.join(rootDir, 'js', 'i18n.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const menuStart = html.indexOf('<div id="menuPanel"');
const menuMarkup = html.slice(menuStart, html.indexOf('<!-- Single-player', menuStart));
const indexIn = (source, needle) => source.indexOf(needle);
const inOrder = (source, needles) => needles.every((needle, position) => indexIn(source, needle) >= 0 && (position === 0 || indexIn(source, needle) > indexIn(source, needles[position - 1])));

console.log('1) home layout');
{
  ok(menuStart > 0, '#menuPanel exists');
  ok(inOrder(menuMarkup, ['id="menuName"', 'id="playBtn"', 'id="mpBtn"', 'class="fame-row"', 'class="minor-row"']), 'playing-as line, Singleplayer, Multiplayer, fame row, minor row in order');
  ok(inOrder(menuMarkup, ['id="playBtn"', 'id="mutatorWeek"', 'id="loadBtn"', 'id="shiftBtn"', 'id="raceBtn"', 'id="mpBtn"']), 'interim order keeps the week strip, resume, shifts and races between the two big buttons');
  const minorRow = menuMarkup.slice(menuMarkup.indexOf('class="minor-row"'));
  ok(inOrder(minorRow, ['id="settingsBtn"', 'id="howtoBtn"', 'id="installBtn"']), 'minor row holds settings, how to play, install in order');
  ok(/id="installBtn"[^>]*class="hidden"|class="hidden"[^>]*id="installBtn"/.test(minorRow), 'install stays hidden by default');
  const fameRow = menuMarkup.slice(menuMarkup.indexOf('class="fame-row"'), menuMarkup.indexOf('class="minor-row"'));
  ok(fameRow.includes('id="boardBtn"') && fameRow.includes('#ph-trophy') && fameRow.includes('#ph-caret-right'), 'fame row holds the leaderboard button with trophy and caret');
  ok(!menuMarkup.includes('id="menuHello"'), 'old hello line is gone');
}

console.log('2) minor row CSS');
{
  const ruleStart = html.indexOf('.minor-row {');
  const rule = html.slice(ruleStart, html.indexOf('}', ruleStart));
  ok(ruleStart > 0 && rule.includes('grid-auto-flow:column') && rule.includes('grid-auto-columns:1fr'), 'minor row is one line of equal columns for 2 or 3 items');
}

console.log('2b) reduced motion');
{
  const reducedMotionStart = html.indexOf('@media (prefers-reduced-motion:reduce)');
  const animationRule = html.slice(reducedMotionStart, html.indexOf('animation:none !important', reducedMotionStart));
  ok(reducedMotionStart > 0 && animationRule.includes('#menuPanel'), 'home panel entrance animation is disabled under reduced motion');
}

console.log('3) i18n');
{
  ok(i18nSource.includes(`'menu.playingAs': 'Giochi come <b id="menuName"></b>'`), 'it playing-as');
  ok(i18nSource.includes(`'menu.playingAs': 'Playing as <b id="menuName"></b>'`), 'en playing-as');
  ok(i18nSource.includes(`'menu.playSub': 'Gira libero o corri contro il tempo'`), 'it play subtitle');
  ok(i18nSource.includes(`'menu.playSub': 'Roam free or race the clock'`), 'en play subtitle');
  ok(i18nSource.includes(`'menu.mpSub': 'Partite pubbliche, stanze e inviti'`), 'it multiplayer subtitle');
  ok(i18nSource.includes(`'menu.mpSub': 'Public games, rooms and invites'`), 'en multiplayer subtitle');
  ok(!i18nSource.includes(`'menu.hello'`), 'menu.hello is gone');
  ok(!html.includes('menu.hello'), 'html no longer references menu.hello');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
