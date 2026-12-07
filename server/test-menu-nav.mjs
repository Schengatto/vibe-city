import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createDom, buildMenus } from './menu-nav-test-dom.mjs';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const navSource = fs.readFileSync(path.join(rootDir, 'js', 'ui/menu-nav.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const loadNav = () => {
  const dom = createDom();
  const menus = buildMenus(dom);
  let observerCallback = null;
  const context = vm.createContext({
    document: dom.document,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    MutationObserver: class { constructor(callback) { observerCallback = callback; } observe() {} },
  });
  vm.runInContext(navSource, context, { filename: 'ui/menu-nav.js' });
  const api = vm.runInContext('({ nextMenuItemIndex, visibleMenuItems, menuStops, openMenuContainer })', context);
  const press = (key, target = dom.document.activeElement) => {
    const event = { key, target, defaultPrevented: false, prevented: false, preventDefault() { event.prevented = true; } };
    dom.listeners.keydown(event);
    return event;
  };
  return { ...dom, ...menus, api, press, mutate: () => observerCallback([]) };
};

console.log('nextMenuItemIndex wraps both ways');
{
  const { api } = loadNav();
  ok(api.nextMenuItemIndex(0, 1, 3) === 1, 'down moves to the next item');
  ok(api.nextMenuItemIndex(2, 1, 3) === 0, 'down on the last item wraps to the first');
  ok(api.nextMenuItemIndex(0, -1, 3) === 2, 'up on the first item wraps to the last');
  ok(api.nextMenuItemIndex(-1, 1, 3) === 0 && api.nextMenuItemIndex(-1, -1, 3) === 2, 'no selection starts at the first or the last item');
}

console.log('visibility filter and navigation stops');
{
  const nav = loadNav();
  const visible = nav.api.visibleMenuItems(nav.screen);
  ok(!visible.includes(nav.document.byId.load) && !visible.includes(nav.document.byId.disabled), 'hidden and disabled buttons are skipped');
  ok(visible.includes(nav.card) && !visible.includes(nav.nameInput), 'role=button items count, inputs do not');
  const stops = nav.api.menuStops(nav.screen);
  ok(stops.filter(item => nav.segment.contains(item)).length === 1 && stops.includes(nav.segmentButtons[1]), 'a segmented control is one stop on its pressed value');
  ok(nav.api.openMenuContainer() === nav.screen, 'the visible menu screen is the open container');
}

console.log('panel shown selects its first item, not the back arrow');
{
  const nav = loadNav();
  ok(nav.document.activeElement === nav.play, 'first visible non-back item is focused at load');
  ok(nav.play.focusOptions && nav.play.focusOptions.preventScroll === true, 'focus on panel show does not scroll');
  ok(nav.play.classList.contains('is-selected'), 'focused item carries is-selected');
  const selectEvent = nav.document.events.at(-1);
  ok(selectEvent.type === 'menu:select' && selectEvent.detail === nav.play, 'menu:select carries the selected element');
  nav.screen.classList.add('hidden');
  nav.otherScreen.classList.remove('hidden');
  nav.mutate();
  ok(nav.document.activeElement === nav.document.byId.other, 'switching panel selects the new first item');
  ok(!nav.play.classList.contains('is-selected'), 'previous selection loses is-selected');
  ok(nav.api.openMenuContainer() === nav.otherScreen, 'a menu screen inside a closed sheet is never the open container');
}

console.log('panel shown selects its primary item first');
{
  const nav = loadNav();
  nav.screen.classList.add('hidden');
  nav.homeScreen.classList.remove('hidden');
  nav.mutate();
  ok(nav.document.activeElement === nav.homePlay && nav.homePlay.classList.contains('is-selected'), 'the primary item wins over earlier items');
}

console.log('panel shown keeps focus already placed inside it');
{
  const nav = loadNav();
  nav.screen.classList.add('hidden');
  nav.mutate();
  nav.screen.classList.remove('hidden');
  nav.document.activeElement = nav.nameInput;
  nav.mutate();
  ok(nav.document.activeElement === nav.nameInput, 'a focused input is not stolen');
}

console.log('arrow keys move the selection with wrap');
{
  const nav = loadNav();
  ok(nav.press('ArrowDown').prevented && nav.document.activeElement === nav.card, 'down skips hidden and disabled items');
  nav.press('ArrowDown');
  ok(nav.document.activeElement === nav.segmentButtons[1], 'down enters the segment on its pressed value');
  nav.press('ArrowDown');
  ok(nav.document.activeElement === nav.settings, 'down leaves the segment in one step');
  nav.press('ArrowDown');
  ok(nav.document.activeElement === nav.back, 'down on the last item wraps to the first');
  nav.press('ArrowUp');
  ok(nav.document.activeElement === nav.settings, 'up on the first item wraps to the last');
  const selections = nav.document.events.filter(event => event.type === 'menu:select').length;
  ok(selections === 6, 'one menu:select per selection change (got ' + selections + ')');
}

console.log('left and right step a segmented control');
{
  const nav = loadNav();
  nav.segmentButtons[1].focus();
  const event = nav.press('ArrowRight');
  ok(event.prevented && nav.segmentButtons[2].clicks === 1 && nav.document.activeElement === nav.segmentButtons[2], 'right clicks and focuses the next value');
  ok(!nav.press('ArrowRight', nav.play).prevented, 'left/right outside a segment are left alone');
}

console.log('keys the menu must not take');
{
  const nav = loadNav();
  nav.document.activeElement = nav.nameInput;
  ok(!nav.press('ArrowDown', nav.nameInput).prevented && nav.document.activeElement === nav.nameInput, 'typing in an input keeps the arrows');
  const handled = { key: 'ArrowDown', target: nav.play, defaultPrevented: true, preventDefault() { handled.prevented = true; } };
  nav.listeners.keydown(handled);
  ok(!handled.prevented, 'a key already handled by its own widget is ignored');
  const dialog = nav.makeElement('div', { attributes: { role: 'dialog' } });
  const dialogButton = nav.makeElement('button');
  dialog.append(dialogButton);
  nav.screen.append(dialog);
  nav.press('Escape', dialogButton);
  ok(nav.back.clicks === 0, 'escape inside a dialog is left to the dialog');
}

console.log('escape goes back from a menu screen only');
{
  const nav = loadNav();
  nav.press('Escape');
  ok(nav.back.clicks === 1, 'escape clicks the visible back arrow');
  nav.pause.classList.remove('hidden');
  nav.mutate();
  ok(nav.document.activeElement === nav.resume, 'opening pause selects its first item');
  nav.press('Escape');
  ok(nav.back.clicks === 1, 'escape in pause is left to togglePause');
  nav.press('ArrowUp');
  ok(nav.document.activeElement === nav.document.byId.quitBtn, 'arrows navigate the pause items with wrap');
}

console.log('hover selects, closing the menu releases focus');
{
  const nav = loadNav();
  nav.listeners.pointerover({ target: nav.settings });
  ok(nav.document.activeElement === nav.settings && nav.settings.focusOptions.preventScroll === true, 'pointer over an item focuses it without scrolling');
  nav.document.activeElement = nav.nameInput;
  nav.listeners.pointerover({ target: nav.card });
  ok(nav.document.activeElement === nav.nameInput, 'hover does not steal focus from a field being typed in');
  nav.settings.focus();
  nav.start.style.display = 'none';
  nav.mutate();
  ok(nav.api.openMenuContainer() === null && nav.document.activeElement === null, 'starting the game blurs the selected item');
}

console.log('index.html wiring');
{
  const navTag = html.indexOf('<script src="js/ui/menu-nav.js"></script>');
  ok(navTag > html.indexOf('<script src="js/ui/ui-menu.js"></script>'), 'menu-nav.js loads after ui-menu.js');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
