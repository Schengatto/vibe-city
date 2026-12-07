import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const kitSource = fs.readFileSync(path.join(rootDir, 'js', 'ui/menu-kit.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const makeElement = tag => {
  const attributes = new Map();
  const listeners = new Map();
  const element = {
    tag,
    children: [],
    dataset: {},
    events: [],
    value: '',
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null; },
    appendChild(child) { element.children.push(child); return child; },
    addEventListener(type, handler) { listeners.set(type, handler); },
    click() { const handler = listeners.get('click'); if (handler) handler(); },
    dispatchEvent(event) { element.events.push(event.type); return true; },
    closest() { return element.segment; },
  };
  return element;
};

const buildPage = (inputId, values, initialValue) => {
  const input = makeElement('input');
  input.value = initialValue;
  const buttons = values.map(value => {
    const button = makeElement('button');
    button.dataset.value = value;
    button.setAttribute('aria-pressed', value === initialValue ? 'true' : 'false');
    return button;
  });
  const segment = makeElement('div');
  segment.dataset.input = inputId;
  for (const button of buttons) button.segment = segment;
  const document = {
    getElementById: id => (id === inputId ? input : null),
    querySelectorAll: selector => (selector.includes('.seg[data-input="' + inputId + '"]') ? buttons : []),
    createElementNS: (namespace, tag) => makeElement(tag),
  };
  return { document, input, buttons };
};

const loadKit = document => {
  const context = vm.createContext({ document, Event: class { constructor(type) { this.type = type; } } });
  vm.runInContext(kitSource, context, { filename: 'ui/menu-kit.js' });
  return vm.runInContext('({ makeIcon, parseInviteCode, setSegmentValue, syncSegmentedControl, bindSegmentedControls })', context);
};

const pressedStates = buttons => buttons.map(button => button.getAttribute('aria-pressed')).join(',');

console.log('setSegmentValue');
{
  const page = buildPage('spSize', ['P', 'M', 'G'], 'P');
  const kit = loadKit(page.document);
  kit.setSegmentValue('spSize', 'M');
  ok(page.input.value === 'M', 'input value set');
  ok(pressedStates(page.buttons) === 'false,true,false', 'only M pressed');
  ok(page.input.events.length === 1 && page.input.events[0] === 'change', 'exactly one change event');
}

console.log('setSegmentValue with a value no button has');
{
  const page = buildPage('spSize', ['P', 'M', 'G'], 'M');
  const kit = loadKit(page.document);
  let threw = false;
  try { kit.setSegmentValue('spSize', 'XL'); } catch { threw = true; }
  ok(!threw, 'does not throw');
  ok(page.input.value === 'XL', 'input value set');
  ok(pressedStates(page.buttons) === 'false,false,false', 'no button pressed');
}

console.log('syncSegmentedControl');
{
  const page = buildPage('spSize', ['P', 'M', 'G'], 'P');
  const kit = loadKit(page.document);
  page.input.value = 'G';
  kit.syncSegmentedControl('spSize');
  ok(pressedStates(page.buttons) === 'false,false,true', 'G pressed from the input value');
  ok(page.input.events.length === 0, 'no event dispatched');
  let threw = false;
  try { kit.syncSegmentedControl('missing'); } catch { threw = true; }
  ok(!threw, 'unknown input id is ignored');
}

console.log('bindSegmentedControls');
{
  const page = buildPage('spSize', ['P', 'M', 'G'], 'P');
  page.document.querySelectorAll = selector => (selector.startsWith('.seg[data-input') ? page.buttons : []);
  const kit = loadKit(page.document);
  kit.bindSegmentedControls();
  page.buttons[2].click();
  ok(page.input.value === 'G' && pressedStates(page.buttons) === 'false,false,true', 'click selects the button value');
  ok(page.input.events.length === 1, 'click dispatches one change event');
}

console.log('makeIcon');
{
  const kit = loadKit(buildPage('x', [], '').document);
  const icon = kit.makeIcon('taxi', 'job-ico');
  ok(icon.getAttribute('class') === 'ico job-ico', 'class is ico plus the extra class');
  ok(icon.getAttribute('aria-hidden') === 'true', 'aria-hidden true');
  ok(icon.children.length === 1 && icon.children[0].tag === 'use' && icon.children[0].getAttribute('href') === '#ph-taxi', 'child use points at the sprite symbol');
  ok(kit.makeIcon('taxi').getAttribute('class') === 'ico', 'class is just ico without an extra class');
}

console.log('parseInviteCode');
{
  const kit = loadKit(buildPage('x', [], '').document);
  ok(kit.parseInviteCode(' abc123 ') === 'ABC123', 'trims and uppercases');
  ok(kit.parseInviteCode('https://libre.city/#room=abc123') === 'ABC123', 'takes the code after room= in a link');
  ok(kit.parseInviteCode('#room=PSHIFT&x=1') === 'PSHIFT', 'stops at the next parameter');
  ok(kit.parseInviteCode('A B C 1 2 3') === 'ABC123', 'removes inner whitespace');
  ok(kit.parseInviteCode('ab') === null, 'too short is null');
  ok(kit.parseInviteCode('ABC-12') === null, 'a dash is null');
  ok(kit.parseInviteCode('') === null, 'empty is null');
  ok(kit.parseInviteCode('ABCDEFGHIJKLM') === null, 'thirteen characters is null');
  ok(kit.parseInviteCode('#room=') === null, 'empty room value is null');
}

console.log('matchSummaryParts');
{
  const i18nSource = fs.readFileSync(path.join(rootDir, 'js', 'core/i18n.js'), 'utf8');
  const context = vm.createContext({ document: undefined, navigator: { language: 'it' }, localStorage: { getItem: () => null, setItem() {} } });
  vm.runInContext(i18nSource, context, { filename: 'core/i18n.js' });
  vm.runInContext(kitSource, context, { filename: 'ui/menu-kit.js' });
  const summarize = (language, options) => {
    vm.runInContext('LANG = ' + JSON.stringify(language), context);
    context.options = options;
    return JSON.stringify(vm.runInContext('matchSummaryParts(options)', context));
  };
  ok(summarize('it', { violence: true, minutes: 0, size: 'M', dayNight: false, mutatorCount: 2 }) === JSON.stringify(['Con armi', 'senza limite', 'media', 'sempre giorno', '2 modificatori']), 'free play parts, italian, no limit and two mutators');
  ok(summarize('it', { violence: false, minutes: 10, size: 'P', dayNight: true, mutatorCount: 0 }) === JSON.stringify(['Senza armi', '10 min', 'piccola', 'giorno e notte']), 'no mutator part when the count is zero');
  ok(summarize('it', { violence: true, minutes: 5, size: 'G', dayNight: true, mutatorCount: 1 }) === JSON.stringify(['Con armi', '5 min', 'grande', 'giorno e notte', '1 modificatore']), 'singular mutator part');
  ok(summarize('en', { visibility: 'public', maxPlayers: 4, police: true, minutes: 15, size: 'G', dayNight: true }) === JSON.stringify(['Public', '4 players', 'with police', '15 min', 'large', 'day and night']), 'host parts, english');
  ok(summarize('en', { visibility: 'private', police: false }) === JSON.stringify(['Private', 'no police']), 'only the present keys produce parts');
  ok(summarize('it', { visibility: 'private', maxPlayers: 4, minutes: 10 }) === JSON.stringify(['Privata', '4 giocatori', '10 min']), 'only the first part is capitalized, italian');
  ok(/'sum\.private': 'privata'/.test(i18nSource) && /'sum\.private': 'private'/.test(i18nSource), 'the i18n values stay lowercase');
  ok(summarize('en', {}) === '[]', 'no options, no parts');
}

console.log('index.html guards');
{
  const fontsUrl = 'https://fonts.googleapis.com/css2?family=Bungee&family=Mr+Dafoe&family=Rubik:wght@400;500&family=JetBrains+Mono:wght@500&display=swap';
  ok(html.includes('<link href="' + fontsUrl + '" rel="stylesheet">'), 'fonts link is Bungee, Mr Dafoe, Rubik and JetBrains Mono');
  ok(!html.includes('unpkg.com'), 'no unpkg.com');
  const regularIcons = ['arrow-left', 'caret-right', 'check', 'moon-stars', 'sun', 'key', 'globe-hemisphere-west', 'users-three', 'trophy', 'traffic-signal', 'timer', 'taxi', 'siren', 'shield-chevron', 'question', 'police-car', 'plus', 'pizza', 'lock-simple', 'infinity', 'gear-six', 'fire-truck', 'download-simple', 'door-open', 'clock-counter-clockwise', 'car-profile', 'ambulance', 'medal', 'flag-checkered'];
  const missingIcons = [...regularIcons.map(name => 'ph-' + name), 'ph-medal-fill', 'ph-play-fill'].filter(id => !html.includes('id="' + id + '"'));
  ok(missingIcons.length === 0, 'sprite has every icon' + (missingIcons.length ? ' (missing ' + missingIcons.join(', ') + ')' : ''));
  const startOpening = html.indexOf('<div id="start">');
  const spriteOpening = html.indexOf('<svg id="iconSprite"');
  ok(spriteOpening > startOpening && html.slice(startOpening + 16, spriteOpening).trim() === '', 'sprite is the first child of #start');
  const kitTag = html.indexOf('<script src="js/ui/menu-kit.js">');
  ok(kitTag > 0 && kitTag < html.indexOf('<script src="js/missions/shift.js">') && kitTag < html.indexOf('<script src="js/ui/ui-hud.js">'), 'menu-kit.js loads before shift.js and ui-*.js');
  const startRuleStart = html.indexOf('\n  #start {');
  const startRule = html.slice(startRuleStart, html.indexOf('}', startRuleStart));
  ok(startRule.includes('justify-content:safe center'), '#start centres with safe center');
  ok(/\n\s*#start > \* \{ flex-shrink:0; \}/.test(html), '#start children do not shrink');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
