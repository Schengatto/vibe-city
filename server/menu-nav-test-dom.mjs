const matchesSimple = (element, selector) => {
  if (selector.startsWith('.')) return element.classList.contains(selector.slice(1));
  const attribute = selector.match(/^\[(\w+)="([^"]+)"\]$/);
  if (attribute) return element.getAttribute(attribute[1]) === attribute[2];
  return element.tagName === selector.toUpperCase();
};

export const createDom = () => {
  const listeners = {};
  const document = {
    activeElement: null,
    events: [],
    addEventListener(type, handler) { listeners[type] = handler; },
    dispatchEvent(event) { document.events.push(event); return true; },
    getElementById: id => document.byId[id] || null,
    byId: {},
  };
  const makeElement = (tag, { id, classes = [], attributes = {}, shown = true } = {}) => {
    const classSet = new Set(classes);
    const element = {
      tagName: tag.toUpperCase(), parent: null, children: [], disabled: false, shown, style: {}, clicks: 0, focusOptions: null,
      classList: {
        contains: name => classSet.has(name),
        add: name => classSet.add(name),
        remove: name => classSet.delete(name),
      },
      getAttribute: name => (name in attributes ? attributes[name] : null),
      setAttribute: (name, value) => { attributes[name] = String(value); },
      append(...children) { for (const child of children) { child.parent = element; element.children.push(child); } return element; },
      descendants() { return element.children.flatMap(child => [child, ...child.descendants()]); },
      matches: selector => selector.split(',').some(part => matchesSimple(element, part.trim())),
      closest(selector) { for (let node = element; node; node = node.parent) if (node.matches(selector)) return node; return null; },
      contains(other) { for (let node = other; node; node = node.parent) if (node === element) return true; return false; },
      querySelectorAll: selector => element.descendants().filter(node => node.matches(selector)),
      querySelector: selector => element.querySelectorAll(selector)[0] || null,
      getClientRects() { for (let node = element; node; node = node.parent) if (!node.shown || node.classList.contains('hidden') || node.style.display === 'none') return []; return [{}]; },
      focus(options) { element.focusOptions = options || null; document.activeElement = element; listeners.focusin({ target: element }); },
      blur() { if (document.activeElement === element) document.activeElement = null; },
      click() { element.clicks++; },
    };
    if (id) document.byId[id] = element;
    return element;
  };
  return { document, listeners, makeElement };
};

export const buildMenus = dom => {
  const { makeElement } = dom;
  const start = makeElement('div', { id: 'start' });
  const back = makeElement('button', { id: 'spBack', classes: ['back-arrow'] });
  const play = makeElement('button', { id: 'play' });
  const hiddenLoad = makeElement('button', { id: 'load', classes: ['hidden'] });
  const disabled = makeElement('button', { id: 'disabled' });
  disabled.disabled = true;
  const card = makeElement('div', { id: 'card', attributes: { role: 'button' } });
  const segment = makeElement('div', { classes: ['seg'] });
  const segmentButtons = ['P', 'M', 'G'].map(value => makeElement('button', { attributes: { 'aria-pressed': value === 'M' ? 'true' : 'false' } }));
  segment.append(...segmentButtons);
  const nameInput = makeElement('input');
  const settings = makeElement('button', { id: 'settings' });
  const screen = makeElement('div', { id: 'spPanel', classes: ['menu-screen'] }).append(back, play, hiddenLoad, disabled, card, segment, nameInput, settings);
  const otherScreen = makeElement('div', { id: 'otherPanel', classes: ['menu-screen', 'hidden'] }).append(makeElement('button', { id: 'other' }));
  const closedSheetScreen = makeElement('div', { classes: ['menu-screen'] }).append(makeElement('button', { id: 'sheetSave' }));
  const closedSheet = makeElement('div', { id: 'sheet', classes: ['hidden'] }).append(closedSheetScreen);
  const homePlay = makeElement('button', { id: 'homePlay', classes: ['big', 'primary'] });
  const homeScreen = makeElement('div', { id: 'homePanel', classes: ['menu-screen', 'hidden'] }).append(makeElement('button', { id: 'rename' }), homePlay);
  start.append(screen, closedSheet, otherScreen, homeScreen);
  const resume = makeElement('button', { id: 'resumeBtn' });
  const pause = makeElement('div', { id: 'pause', classes: ['hidden'] }).append(resume, makeElement('button', { id: 'quitBtn' }));
  return { start, screen, otherScreen, homeScreen, homePlay, back, play, card, segment, segmentButtons, nameInput, settings, pause, resume };
};
