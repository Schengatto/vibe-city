const MENU_NAV_ITEM_SELECTOR = 'button, [role="button"]';
const MENU_NAV_VERTICAL_STEPS = { ArrowDown: 1, ArrowUp: -1 };
const MENU_NAV_HORIZONTAL_STEPS = { ArrowRight: 1, ArrowLeft: -1 };
const MENU_NAV_TYPING_TAGS = /^(INPUT|SELECT|TEXTAREA)$/;
const MENU_NAV_OWN_KEYS_SCOPE = '[role="dialog"], [role="menu"]';
let selectedMenuItem = null;
let openMenuNavContainer = null;

function nextMenuItemIndex(currentIndex, step, itemCount) {
  if (currentIndex < 0) return step > 0 ? 0 : itemCount - 1;
  return (currentIndex + step + itemCount) % itemCount;
}

function isMenuItemVisible(item) {
  return !item.disabled && item.getClientRects().length > 0;
}

function visibleMenuItems(container) {
  return [...container.querySelectorAll(MENU_NAV_ITEM_SELECTOR)].filter(isMenuItemVisible);
}

function segmentStop(segment) {
  const buttons = visibleMenuItems(segment);
  return buttons.find(button => button === document.activeElement)
    || buttons.find(button => button.getAttribute('aria-pressed') === 'true')
    || buttons[0];
}

function menuStops(container) {
  return visibleMenuItems(container).filter(item => {
    const segment = item.closest('.seg');
    return !segment || item === segmentStop(segment);
  });
}

function isTypingTarget(element) {
  return !!element && MENU_NAV_TYPING_TAGS.test(element.tagName);
}

function openMenuContainer() {
  const pauseOverlay = document.getElementById('pause');
  if (pauseOverlay && !pauseOverlay.classList.contains('hidden')) return pauseOverlay;
  const startScreen = document.getElementById('start');
  if (!startScreen || startScreen.style.display === 'none') return null;
  return [...startScreen.querySelectorAll('.menu-screen')].find(screen => screen.getClientRects().length > 0) || null;
}

function markSelectedMenuItem(item) {
  if (item === selectedMenuItem) return;
  if (selectedMenuItem) selectedMenuItem.classList.remove('is-selected');
  selectedMenuItem = item;
  item.classList.add('is-selected');
  document.dispatchEvent(new CustomEvent('menu:select', { detail: item }));
}

function pressMenuBack(container) {
  if (!container.classList.contains('menu-screen')) return;
  const backButton = container.querySelector('.back-arrow');
  if (backButton && isMenuItemVisible(backButton)) backButton.click();
}

function stepSegment(segment, step) {
  const buttons = visibleMenuItems(segment);
  const pressedIndex = buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true');
  const nextButton = buttons[nextMenuItemIndex(pressedIndex, step, buttons.length)];
  if (!nextButton) return;
  nextButton.click();
  nextButton.focus();
}

function stepMenuSelection(container, step) {
  const stops = menuStops(container);
  if (!stops.length) return;
  stops[nextMenuItemIndex(stops.indexOf(document.activeElement), step, stops.length)].focus();
}

function onMenuNavKeydown(event) {
  if (event.defaultPrevented || isTypingTarget(event.target)) return;
  if (event.target.closest && event.target.closest(MENU_NAV_OWN_KEYS_SCOPE)) return;
  const container = openMenuContainer();
  if (!container) return;
  if (event.key === 'Escape') { pressMenuBack(container); return; }
  const segment = event.target.closest && event.target.closest('.seg');
  if (segment && MENU_NAV_HORIZONTAL_STEPS[event.key]) {
    event.preventDefault();
    stepSegment(segment, MENU_NAV_HORIZONTAL_STEPS[event.key]);
    return;
  }
  if (!MENU_NAV_VERTICAL_STEPS[event.key]) return;
  event.preventDefault();
  stepMenuSelection(container, MENU_NAV_VERTICAL_STEPS[event.key]);
}

function onMenuNavFocusIn(event) {
  const item = event.target;
  const container = openMenuContainer();
  if (!container || !item.matches || !item.matches(MENU_NAV_ITEM_SELECTOR) || !container.contains(item)) return;
  markSelectedMenuItem(item);
}

function onMenuNavPointerOver(event) {
  if (isTypingTarget(document.activeElement)) return;
  const item = event.target.closest && event.target.closest(MENU_NAV_ITEM_SELECTOR);
  const container = openMenuContainer();
  if (!item || !container || item === document.activeElement || !container.contains(item)) return;
  if (isMenuItemVisible(item)) item.focus({ preventScroll: true });
}

function releaseClosedMenuFocus() {
  if (selectedMenuItem && document.activeElement === selectedMenuItem) selectedMenuItem.blur();
}

function selectFirstMenuItem() {
  const container = openMenuContainer();
  if (container === openMenuNavContainer) return;
  openMenuNavContainer = container;
  if (!container) { releaseClosedMenuFocus(); return; }
  if (container.contains(document.activeElement)) return;
  const stops = menuStops(container);
  const firstItem = stops.find(item => item.classList.contains('primary'))
    || stops.find(item => !item.classList.contains('back-arrow')) || stops[0];
  if (firstItem) firstItem.focus({ preventScroll: true });
}

function watchMenuContainers() {
  const observer = new MutationObserver(selectFirstMenuItem);
  const startScreen = document.getElementById('start');
  const pauseOverlay = document.getElementById('pause');
  const watchedAttributes = ['class', 'hidden', 'style'];
  if (startScreen) observer.observe(startScreen, { attributes: true, attributeFilter: watchedAttributes, subtree: true });
  if (pauseOverlay) observer.observe(pauseOverlay, { attributes: true, attributeFilter: watchedAttributes });
}

document.addEventListener('keydown', onMenuNavKeydown);
document.addEventListener('focusin', onMenuNavFocusIn);
document.addEventListener('pointerover', onMenuNavPointerOver);
watchMenuContainers();
selectFirstMenuItem();
