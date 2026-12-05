const FIRST_RUN_SETUP = { mins: 10, size: 'P', violence: true, dayNight: false };
function firstRunIntent(code, name) {
  return { code, mins: FIRST_RUN_SETUP.mins, violence: FIRST_RUN_SETUP.violence, dayNight: FIRST_RUN_SETUP.dayNight, name, mutators: [] };
}
function startFirstRunMatch() {
  const code = makeSizedRoomCode(FIRST_RUN_SETUP.size);
  store.set('spIntent', firstRunIntent(code, playerName));
  store.set('firstHints', { step: 0 });
  location.hash = 'room=' + code;
  location.reload();
}
