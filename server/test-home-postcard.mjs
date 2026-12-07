import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const postcardSource = fs.readFileSync(path.join(rootDir, 'js', 'ui/home-postcard.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const makeElement = (id, classes = [], text = '') => {
  const classSet = new Set(classes);
  const element = {
    id, textContent: text, children: [], style: {}, dataset: {}, offsetWidth: 0, developCount: 0,
    classList: {
      contains: name => classSet.has(name),
      add: name => { if (name === 'develop') element.developCount++; classSet.add(name); },
      remove: name => classSet.delete(name),
    },
    querySelector: selector => {
      const classNames = selector.split(',').map(part => part.trim().replace(/^\./, ''));
      return element.children.find(child => classNames.some(name => child.classList.contains(name))) || null;
    },
  };
  return element;
};

const makeHomeButton = (id, label, sub, subClass = 'big-s') => {
  const button = makeElement(id, ['big']);
  button.children.push(makeElement('', ['big-t'], ` ${label} `), makeElement('', [subClass], sub));
  return button;
};

const loadPostcard = () => {
  const listeners = {};
  const preloaded = [];
  let observerCallback = null;
  const buttons = {
    renameBtn: makeElement('renameBtn', ['who-edit']),
    profileBtn: makeHomeButton('profileBtn', 'Profile', '1200 / 2000 XP', 'pc-xp'),
    playBtn: makeHomeButton('playBtn', 'Singleplayer', 'Drive free or race the clock'),
    mpBtn: makeHomeButton('mpBtn', 'Multiplayer', 'Public matches, rooms and invites'),
  };
  const homePanel = makeElement('menuPanel', ['menu-screen', 'hidden']);
  homePanel.children.push(...Object.values(buttons));
  const byId = {
    ...buttons, menuPanel: homePanel,
    homePostcardPhoto: makeElement('homePostcardPhoto', ['postcard-photo']),
    homePostcardCaption: makeElement('homePostcardCaption'),
    homePostcardDesc: makeElement('homePostcardDesc'),
  };
  homePanel.querySelector = selector => (selector === '.is-selected' ? Object.values(buttons).find(button => button.classList.contains('is-selected')) || null : null);
  const document = { getElementById: id => byId[id] || null, addEventListener: (type, handler) => { listeners[type] = handler; } };
  const context = vm.createContext({
    document,
    Image: class { set src(url) { preloaded.push(url); } },
    MutationObserver: class { constructor(callback) { observerCallback = callback; } observe() {} },
  });
  vm.runInContext(postcardSource, context, { filename: 'ui/home-postcard.js' });
  const api = vm.runInContext('({ homePostcardPhotoUrl, homePostcardText })', context);
  const select = button => listeners['menu:select']({ detail: button });
  const openHome = () => { homePanel.classList.remove('hidden'); observerCallback(); };
  return { api, byId, buttons, select, openHome, preloaded, photo: byId.homePostcardPhoto };
};

console.log('1) photo mapping');
{
  const { api } = loadPostcard();
  const expected = { profileBtn: 'profile', playBtn: 'play', mpBtn: 'mp', boardBtn: 'board', settingsBtn: 'settings' };
  ok(Object.entries(expected).every(([id, name]) => api.homePostcardPhotoUrl(id) === `icons/menu-photo-${name}.png`), 'each home entry maps to its photo');
  ok(api.homePostcardPhotoUrl('renameBtn') === null && api.homePostcardPhotoUrl(undefined) === null, 'other buttons have no photo');
  ok(Object.values(expected).every(name => fs.existsSync(path.join(rootDir, 'icons', `menu-photo-${name}.png`))), 'the five photos exist in icons/');
}

console.log('2) caption and description');
{
  const { api, buttons } = loadPostcard();
  const playText = api.homePostcardText(buttons.playBtn);
  ok(playText.caption === 'Singleplayer' && playText.description === 'Drive free or race the clock', 'caption is the label, description the subtitle');
  ok(api.homePostcardText(buttons.profileBtn).description === '1200 / 2000 XP', 'the profile entry describes itself with its XP line');
}

console.log('3) selection drives the postcard');
{
  const nav = loadPostcard();
  nav.select(nav.buttons.mpBtn);
  ok(nav.photo.style.backgroundImage === "url('icons/menu-photo-mp.png')", 'selecting Multiplayer shows its photo');
  ok(nav.byId.homePostcardCaption.textContent === 'Multiplayer' && nav.byId.homePostcardDesc.textContent === 'Public matches, rooms and invites', 'caption and description follow the selection');
  ok(nav.photo.developCount === 1 && nav.photo.classList.contains('develop'), 'a new photo develops');
  nav.select(nav.buttons.mpBtn);
  ok(nav.photo.developCount === 1, 'the same photo does not develop again');
  nav.select(nav.buttons.renameBtn);
  ok(nav.photo.style.backgroundImage === "url('icons/menu-photo-mp.png')" && nav.byId.homePostcardCaption.textContent === 'Multiplayer', 'the rename pencil keeps the current postcard');
}

console.log('4) opening the home');
{
  const nav = loadPostcard();
  ok(nav.preloaded.length === 0 && !nav.photo.style.backgroundImage, 'nothing loads while the home is hidden');
  nav.openHome();
  ok(nav.preloaded.length === 5, 'the five photos preload when the home opens');
  ok(nav.photo.style.backgroundImage === "url('icons/menu-photo-play.png')", 'with nothing selected the postcard shows Singleplayer');
  nav.buttons.profileBtn.classList.add('is-selected');
  nav.openHome();
  ok(nav.preloaded.length === 5, 'photos preload only once');
  ok(nav.photo.style.backgroundImage === "url('icons/menu-photo-profile.png')", 'reopening shows the selected entry');
}

console.log('5) markup and wiring');
{
  const homeMarkup = html.slice(html.indexOf('<div id="menuPanel"'), html.indexOf('<div id="renameSheet"'));
  ok(/<div class="postcard-side" aria-hidden="true">\s*<figure class="postcard"><div id="homePostcardPhoto" class="postcard-photo"><\/div><figcaption id="homePostcardCaption"><\/figcaption><\/figure>/.test(homeMarkup), 'the postcard sits inside the home, hidden from assistive tech');
  ok(homeMarkup.indexOf('id="homePostcardDesc"') > homeMarkup.indexOf('id="settingsBtn"'), 'the postcard follows the menu entries');
  const scriptTag = html.indexOf('<script src="js/ui/home-postcard.js"></script>');
  ok(scriptTag > html.indexOf('<script src="js/ui/menu-nav.js"></script>'), 'home-postcard.js loads after menu-nav.js');
  const reducedMotion = html.slice(html.indexOf('@media (prefers-reduced-motion:reduce)'), html.indexOf('animation:none !important'));
  ok(reducedMotion.includes('#homePostcardPhoto') && reducedMotion.includes('#menuPanel .big::before'), 'the photo develop and the selection slab stop under reduced motion');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
