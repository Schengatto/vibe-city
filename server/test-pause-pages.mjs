import vm from 'node:vm';
import { readUiSource, readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const html = readSource('../index.html');
const uiSource = readUiSource();
const inputSource = readSource('ui/input.js');
const i18nSource = readSource('core/i18n.js');
const pauseMarkup = html.slice(html.indexOf('<div id="pause"'), html.indexOf('<div id="gameOver"'));
const sectionMarkup = id => pauseMarkup.slice(pauseMarkup.indexOf(`<section id="${id}"`), pauseMarkup.indexOf('</section>', pauseMarkup.indexOf(`<section id="${id}"`)));
const existsInBothLanguages = key => i18nSource.split(`'${key}':`).length === 3;

console.log('1) no guide over the game');
ok(!html.includes('id="hint"') && !/#hint\b/.test(html), 'no controls box is drawn over the game');
ok(!/KeyH|toggleHelp/.test(inputSource + uiSource), 'H no longer toggles an in-game guide');
ok(!/'(hint|guide)\.(short|full|key|title|controls|tips)':/.test(i18nSource), 'old in-game guide strings are gone');

console.log('2) pause markup');
ok(/data-pause-page="controls" data-i18n="pause\.controls"/.test(pauseMarkup) && /data-pause-page="howto" data-i18n="pause\.howto"/.test(pauseMarkup), 'pause menu has a Controls entry and a How to play entry');
const controlsPage = sectionMarkup('pauseControls');
const howtoPage = sectionMarkup('pauseHowto');
ok(controlsPage.includes('<h2 id="pauseControlsTitle"') && howtoPage.includes('<h2 id="pauseHowtoTitle"'), 'each page has its own title');
ok(['howto.kb1', 'howto.kb3', 'howto.kbHose', 'howto.kb4', 'howto.kb5', 'howto.kb7', 'howto.kb8', 'howto.kbVest', 'howto.kb6', 'howto.kbMap', 'howto.kbScore', 'howto.kbEmote', 'howto.kb9']
  .every(key => controlsPage.includes(`data-i18n-html="${key}"`)), 'controls page lists every keyboard shortcut of the old guide');
ok([1, 2, 3, 4, 5, 6, 7].every(index => controlsPage.includes(`data-i18n="howto.t${index}"`)), 'controls page lists the touch controls');
ok([1, 2, 3, 4, 5].every(index => howtoPage.includes(`data-i18n-html="howto.job${index}"`)) && [1, 2, 3, 4, 5, 6].every(index => howtoPage.includes(`data-i18n-html="howto.city${index}"`)) && howtoPage.includes('data-i18n-html="howto.cityBust"'), 'how to play page covers jobs, city and arrests');
ok(controlsPage.includes('class="mbtn pause-page-back"') && howtoPage.includes('class="mbtn pause-page-back"'), 'each page has a back button');
ok(['pause.controls', 'pause.howto', 'pause.back', 'howto.kbHose', 'howto.kbVest', 'howto.kbMap', 'howto.kbScore', 'howto.kbEmote', 'howto.cityBust'].every(existsInBothLanguages), 'new strings exist in it and en');

console.log('3) pause styles');
ok(/#pause\[data-page="controls"\] #pauseControls, #pause\[data-page="howto"\] #pauseHowto \{ display:flex; \}/.test(html), 'only the chosen page is shown');
ok(/#pause\[data-page\] > :not\(\.pause-page\) \{ display:none; \}/.test(html), 'an open page hides the pause buttons and title');
ok(/body\.touch #pause \.pg-kb, body:not\(\.touch\) #pause \.pg-touch \{ display:none; \}/.test(html), 'controls page shows the scheme of the device');
ok(/#pause \.keycap \{[^}]*var\(--vc-mint\)[^}]*'Bungee'/.test(html) && /#pause \.pg-group \{[^}]*'Bungee'[^}]*var\(--vc-pink\)/.test(html), 'pages use the Vice City menu palette and font');

console.log('4) navigation');
const elements = {};
const fakeElement = selector => {
  const classes = new Set(selector === '#pause' ? [] : ['hidden']);
  return { selector, focused: false, textContent: '', disabled: false, dataset: {}, focus() { this.focused = true; },
    classList: { contains: name => classes.has(name), add: name => classes.add(name), remove: name => classes.delete(name),
      toggle: (name, force) => ((force ?? !classes.has(name)) ? classes.add(name) : classes.delete(name)) } };
};
const context = { started: true, paused: true, runConfig: null, netActive: () => false, t: key => key, engineGain() {}, releaseHeldInput() {} };
context.$ = selector => (elements[selector] ||= fakeElement(selector));
vm.createContext(context);
const uiMatchSource = readSource('ui/ui-match.js');
vm.runInContext(['PAUSE_PAGE_SECTIONS', 'currentPausePage', 'showPausePage', 'togglePause'].map(name => extractTopLevel(uiMatchSource, name)).join('\n'), context);
const page = () => vm.runInContext('currentPausePage()', context);
const isPaused = () => vm.runInContext('paused', context);

vm.runInContext("showPausePage('controls')", context);
ok(page() === 'controls' && elements['#pauseControls .pause-page-back'].focused, 'Controls opens its page and focuses its back button');
vm.runInContext('togglePause()', context);
ok(page() === '' && isPaused() && elements['[data-pause-page="controls"]'].focused, 'Esc goes back to the pause list without resuming, on the Controls entry');
context.$('#pauseHowto .pause-page-body').scrollTop = 207;
vm.runInContext("showPausePage('howto')", context);
ok(elements['#pauseHowto .pause-page-body'].scrollTop === 0, 'a reopened page starts from the top');
vm.runInContext("showPausePage('')", context);
ok(page() === '' && elements['[data-pause-page="howto"]'].focused, 'back returns focus to the How to play entry');
vm.runInContext("showPausePage('howto'); paused = false; togglePause()", context);
ok(page() === '' && isPaused(), 'a fresh pause always opens on the button list');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
