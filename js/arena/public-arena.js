const PUBLIC_ARENA_CODE_STORE_KEY = 'publicArenaCode';
let publicArenaCode = null;

function rememberPublicArenaCode(code) {
  publicArenaCode = code;
  if (code && store.get(PUBLIC_ARENA_CODE_STORE_KEY, null) !== code) store.set(PUBLIC_ARENA_CODE_STORE_KEY, code);
}

function renderPublicArenaButton(rooms, settled, elapsedSec) {
  const button = $('#mpArenaBtn'), count = $('#mpArenaCount'), round = $('#mpArenaTime');
  if (!button || !count) return;
  const arena = findPublicArena(rooms);
  const state = publicArenaButtonState(arena, settled, elapsedSec);
  rememberPublicArenaCode(arena ? arena.code : null);
  button.classList.toggle('hidden', state.hidden);
  button.classList.toggle('full', !!state.full);
  button.disabled = state.disabled;
  count.textContent = state.countLabel;
  if (!round) return;
  round.textContent = state.roundText;
  round.classList.toggle('hidden', !state.roundText);
}

function joinPublicArena() {
  if (publicArenaCode) joinPublicGame(publicArenaCode);
}

function reloadIntoPublicRoom(code) {
  store.set('joinIntent', { code, pass: '', auto: true });
  location.hash = 'room=' + code;
  location.reload();
}

function renderNextRoundButton(endReason) {
  const button = $('#goNextRound');
  if (!button) return;
  const arenaCode = store.get(PUBLIC_ARENA_CODE_STORE_KEY, null);
  button.classList.toggle('hidden', !isPublicArenaRound(ROOM_CODE, arenaCode, endReason));
}

function playNextArenaRound() {
  reloadIntoPublicRoom(ROOM_CODE);
}
