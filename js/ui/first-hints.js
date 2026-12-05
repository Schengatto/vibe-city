const FIRST_HINT_KEYS = ['firstHint.car', 'firstHint.job', 'firstHint.finish'];
const firstHintsState = () => store.get('firstHints', null);
function firstHintsPending() {
  const state = firstHintsState();
  return !!state && typeof state.step === 'number' && state.step < FIRST_HINT_KEYS.length;
}
function firstHintKeyAt(step) {
  return step === 0 && usingTouch ? 'firstHint.carTouch' : FIRST_HINT_KEYS[step];
}
function firstHintsRender() {
  const box = $('#firstHint');
  if (!box) return;
  const pending = firstHintsPending();
  box.hidden = !pending;
  if (!pending) return;
  $('#firstHintText').textContent = t(firstHintKeyAt(firstHintsState().step));
}
function firstHintsHide() {
  const box = $('#firstHint');
  if (box) box.hidden = true;
}
const firstHintsBlocked = () => netActive() || !!runConfig || !!survivalRun || !firstHintsPending();
function firstHintsBegin() {
  if (firstHintsBlocked()) return false;
  firstHintsRender();
  return true;
}
function firstHintsAdvance(reached) {
  if (firstHintsBlocked()) return;
  const step = Math.max(firstHintsState().step, reached);
  store.set('firstHints', step >= FIRST_HINT_KEYS.length ? { done: true } : { step });
  firstHintsRender();
}
function firstHintsDismiss() {
  store.set('firstHints', { done: true });
  firstHintsHide();
}
gameEvents.on('vehicle:enter', () => firstHintsAdvance(1));
gameEvents.on('job:start', () => firstHintsAdvance(2));
gameEvents.on('job:complete', () => firstHintsAdvance(FIRST_HINT_KEYS.length));
const firstHintCloseButton = $('#firstHintClose');
if (firstHintCloseButton) firstHintCloseButton.onclick = firstHintsDismiss;
