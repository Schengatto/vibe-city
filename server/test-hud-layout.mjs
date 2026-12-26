import vm from 'node:vm';
import { readUiSource, readSource, readRenderSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const html = readSource('../index.html');
const renderSource = readRenderSource();
const uiSource = readUiSource();
const raceSource = readSource('race/race-hud.js');
const inputSource = readSource('ui/input.js');
const i18nSource = readSource('core/i18n.js');

const hudTopMarkupStart = html.indexOf('<div id="hudTop">');
const hudTopMarkupEnd = html.indexOf('<div id="mapFull"');
const hudTopMarkup = html.slice(hudTopMarkupStart, hudTopMarkupEnd);
const pauseMarkup = html.slice(html.indexOf('<div id="pause"'), html.indexOf('<div id="gameOver"'));
const hudTopRule = html.match(/#hudTop \{[^}]*\}/)[0];

ok(hudTopMarkupStart > 0 && hudTopMarkupEnd > hudTopMarkupStart, 'hudTop markup block exists');
for (const edge of ['top', 'left', 'right']) ok(hudTopRule.includes(`env(safe-area-inset-${edge}`), `#hudTop padding uses the ${edge} safe-area inset`);
for (const id of ['hudLeft', 'hudCentre', 'hudRight', 'missionLine', 'wanted', 'status', 'shiftHud', 'hudSecondary', 'btnPause', 'mini']) {
  ok(hudTopMarkup.includes(`id="${id}"`), `#${id} sits inside #hudTop`);
}
const secondaryMarkup = hudTopMarkup.slice(hudTopMarkup.indexOf('id="hudSecondary"'), hudTopMarkup.indexOf('<canvas'));
for (const id of ['score', 'gear', 'mutatorBadges']) ok(secondaryMarkup.includes(`id="${id}"`), `#${id} is in the secondary row`);
ok(hudTopMarkup.indexOf('id="mini"') > hudTopMarkup.indexOf('id="status"'), 'minimap follows the status block in the right zone');

ok(!html.includes('id="btnMissions"') && !html.includes('id="btnLadder"'), 'touch missions and ladder buttons are gone');
ok(pauseMarkup.includes('id="pauseMissions"') && pauseMarkup.includes('id="pauseLadder"'), 'pause panel holds the missions and ladder buttons');
ok(!inputSource.includes("bindBtn('btnMissions'") && !inputSource.includes("bindBtn('btnLadder'"), 'input.js no longer binds the removed buttons');
ok(/\$\('#pauseLadder'\);[^\n]*netActive\(\)/.test(uiSource), 'togglePause shows the ladder button only in multiplayer');
ok(/onClick\('pauseMissions'/.test(uiSource) && /onClick\('pauseLadder'/.test(uiSource), 'pause buttons are wired');

ok(!renderSource.includes('roundRect(vw / 2 - tw / 2 - 12, 10,'), 'the render files no longer draws the mission box on the canvas');
ok(renderSource.includes('setMissionLine('), 'the render files feed the DOM mission line');
ok(/hudBandBottom\(\)/.test(renderSource), 'gunshop box offsets itself with hudBandBottom()');
const raceHudSource = raceSource.slice(raceSource.indexOf('function drawRaceHud()'), raceSource.indexOf('function drawRace()'));
ok(/top = hudBandBottom\(\) \+ 8/.test(raceHudSource), 'race box offsets itself with hudBandBottom()');
ok(!/roundRect\([^,]+, 10,/.test(raceHudSource) && !/, 30\)/.test(raceHudSource), 'race box has no fixed top or baseline');
ok(/#hudCentre:has\(#shiftHud:not\(\.hidden\)\) #missionLine \{[^}]*display:block; white-space:nowrap/.test(html), 'mission line clamps to one line while the shift row is visible');
ok(/body\.touch #hudCentre \{[^}]*align-self:stretch/.test(html), 'narrow touch centre zone takes the column width, so the clamped line ellipsises');
const touchShiftRule = html.match(/body\.touch #shiftHud \{[^}]*\}/)[0];
ok(/display:-webkit-box/.test(touchShiftRule) && /-webkit-line-clamp:2/.test(touchShiftRule), 'touch shift row clamps to two lines');
ok(/\n  #missionLine \{[^}]*white-space:nowrap/.test(html) && /\n  #shiftHud \{[^}]*white-space:nowrap/.test(html), 'desktop mission and shift rows stay on one line');
ok(!/\n  #missionLine \{[^}]*text-shadow/.test(html), 'the rounded, clipped mission line has no text shadow, whose first draw drops a frame');

ok(i18nSource.split("'pause.missions'").length === 3 && i18nSource.split("'pause.ladder'").length === 3, 'pause.missions and pause.ladder exist in both languages');

const makeElement = () => ({
  textContent: '',
  hiddenState: true,
  classList: { toggle(name, force) { this.owner.hiddenState = force; }, owner: null },
});
const missionLine = makeElement();
missionLine.classList.owner = missionLine;
let rectReads = 0;
let rightPosition = 'static';
const bottoms = { '#hudLeft': 50, '#hudCentre': 80, '#hudRight': 200 };
const resizeListeners = [];
const context = {
  $: selector => selector === '#missionLine' ? missionLine : { getBoundingClientRect: () => { rectReads++; return { bottom: bottoms[selector] }; } },
  getComputedStyle: () => ({ position: rightPosition }),
  addEventListener: (type, listener) => { if (type === 'resize') resizeListeners.push(listener); },
};
vm.createContext(context);
const band = vm.runInContext(
  uiSource.slice(uiSource.indexOf('const missionLineEl'), uiSource.indexOf('function togglePause(')) +
  '\n({ setMissionLine, hudBandBottom });',
  context
);

band.setMissionLine('Deliver');
ok(missionLine.textContent === 'Deliver' && missionLine.hiddenState === false, 'setMissionLine writes text and shows the line');
missionLine.textContent = 'sentinel';
band.setMissionLine('Deliver');
ok(missionLine.textContent === 'sentinel', 'setMissionLine skips the write when the text is unchanged');
band.setMissionLine('');
ok(missionLine.hiddenState === true, 'empty text hides the line');

ok(band.hudBandBottom() === 80, 'band bottom is the lowest of the left and centre zones');
const readsAfterFirst = rectReads;
band.hudBandBottom(); band.hudBandBottom();
ok(rectReads === readsAfterFirst, 'band bottom is cached between calls');
rightPosition = 'absolute';
resizeListeners.forEach(listener => listener());
ok(band.hudBandBottom() === 200, 'band bottom includes the pinned right zone after a resize');

const hudCentreMarkup = html.slice(html.indexOf('<div id="hudCentre">'), html.indexOf('<div id="hudRight">'));
ok(hudCentreMarkup.includes('id="bountyBadge"'), 'bounty badge flows inside the centre zone');
ok(/<div id="hudCentre">\s*<div id="mpBadge"/.test(html), 'multiplayer badge is the first child of the centre zone');
ok(!/\n\s*#mpBadge \{[^}]*position:absolute/.test(html), 'desktop multiplayer badge flows in the centre zone instead of floating');
ok(/body\.touch #mpBadge \{[^}]*position:fixed/.test(html), 'touch multiplayer badge stays pinned to the viewport bottom');
ok(/function togglePause\(\) \{\s*if \(!started\) return;\s*const openLadder = \$\('#ladder'\);\s*if \(openLadder && !openLadder\.classList\.contains\('hidden'\)\) \{ openLadder\.classList\.add\('hidden'\); return; \}/.test(uiSource), 'togglePause closes an open ladder before toggling pause');
ok(/observe\(\$\('#hudTop'\)\)[\s\S]*observe\(\$\('#hudRight'\)\)/.test(uiSource), 'band observer watches the right zone too');
ok(/#btnPause \{[^}]*padding:0[^}]*appearance:none[^}]*outline:none[^}]*font-family:inherit/.test(html), 'pause button keeps the touch button reset');
ok(/'lad\.hint': 'Premi Tab per chiudere[^']*⏸/.test(i18nSource) && /'lad\.hint': 'Press Tab to close[^']*⏸/.test(i18nSource), 'ladder hint names the pause route on touch');
ok(/pauseMissions[^\n]*netActive\(\) \|\| !!runConfig\)/.test(uiSource), 'pause hides missions in multiplayer and in every run mode');
ok(/function hornOrSiren\(\) \{\s*if \(!started \|\| !player\.car \|\| inRaceRun\(\)\) return;/.test(inputSource), 'horn is silent during a race');

const viewportBound = /width:max-content;[^}]*max-width:calc\(100vw - 24px\)/;
const toastRule = html.match(/\n  #toast \{[^}]*\}/)[0];
ok(viewportBound.test(toastRule) && /white-space:normal/.test(toastRule) && !/nowrap/.test(toastRule), '#toast base rule is bounded to the viewport and wraps');
const emoteBarRule = html.match(/\n  #emoteBar \{[^}]*\}/)[0];
ok(viewportBound.test(emoteBarRule) && /flex-wrap:wrap/.test(emoteBarRule), '#emoteBar base rule is bounded to the viewport and wraps');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
