onClick('pubHaveCode', showJoinPanel);
onClick('pubCreate', () => { const hostButton = $('#mpHostBtn'); if (hostButton) hostButton.onclick(); });
onClick('publicBack', () => showPanel('mpPanel'));
const HOST_INPUT_IDS = ['hostVisibility', 'hostMax', 'hostPolice', 'hostDuration', 'hostDayNight', 'hostSize'];
let hostPassRevealed = false;
function syncHostPassField() {
  const visibility = $('#hostVisibility');
  const passInput = $('#hostPass');
  const passField = $('#hostPassField'), passToggle = $('#hostPassToggle');
  const isPublic = !!visibility && visibility.value === 'public';
  if (isPublic) { hostPassRevealed = false; if (passInput) passInput.value = ''; }
  const fieldShown = !isPublic && (hostPassRevealed || (!!passInput && passInput.value !== ''));
  if (passField) passField.classList.toggle('hidden', !fieldShown);
  if (passToggle) passToggle.classList.toggle('hidden', isPublic || fieldShown);
}
function revealHostPass() {
  hostPassRevealed = true;
  syncHostPassField();
  const passInput = $('#hostPass');
  if (passInput) passInput.focus();
}
function renderHostHints() {
  const visibilityHint = $('#hostVisibilityHint');
  if (visibilityHint) visibilityHint.textContent = t($('#hostVisibility').value === 'private' ? 'host.visHintPrivate' : 'host.visHintPublic');
  const policeHint = $('#hostPoliceHint');
  if (policeHint) policeHint.textContent = t($('#hostPolice').value === 'off' ? 'host.policeHintOff' : 'host.policeHintOn');
}
function renderHostSummary() {
  const summary = $('#hostSummary'); if (!summary) return;
  summary.textContent = matchSummaryParts({
    visibility: $('#hostVisibility').value,
    maxPlayers: +$('#hostMax').value,
    police: $('#hostPolice').value !== 'off',
    minutes: +$('#hostDuration').value,
    size: $('#hostSize').value,
    dayNight: $('#hostDayNight').value !== 'off'
  }).join(' · ');
}
function refreshHostSetup() {
  renderHostHints();
  renderHostSummary();
  syncHostPassField();
}
for (const inputId of HOST_INPUT_IDS) { const input = $('#' + inputId); if (input) input.addEventListener('change', refreshHostSetup); }
onClick('hostPassToggle', revealHostPass);
onClick('mpHostBtn', () => {
  const s = $('#hostStatus'); if (s) s.textContent = '';
  const titleInput = $('#hostTitle');
  if (titleInput && !titleInput.value.trim() && playerName) titleInput.value = t('host.titleDefault', { name: playerName });
  for (const inputId of HOST_INPUT_IDS) syncSegmentedControl(inputId);
  arenaPickerOpen();
  renderHostHints();
  renderHostSummary();
  syncHostPassField();
  showPanel('hostPanel');
});
onClick('hostBack', () => showPanel('mpPanel'));
onClick('joinBack', () => showPanel('mpPanel'));
const NET_ERRS = ['offline', 'noserver', 'pass', 'full', 'notfound', 'exists', 'badcode', 'timeout', 'qfull', 'noarena', 'arenabad', 'reload'];
function netErrText(err) {
  return NET_ERRS.includes(err) ? t('net.err.' + err) : t('net.err.other', { err });
}

function makeSizedRoomCode(sizeChar) {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let tail = '';
  for (let i = 0; i < 5; i++) tail += A[Math.floor(Math.random() * A.length)];
  return (/[PMG]/.test(sizeChar) ? sizeChar : 'P') + tail;
}
onClick('hostGo', async () => {
  const arena = arenaPickerSelected();
  const isPublic = !!$('#hostVisibility') && $('#hostVisibility').value === 'public';
  const pass = !isPublic && $('#hostPass') ? $('#hostPass').value : '';
  const typedTitle = $('#hostTitle') ? $('#hostTitle').value.trim() : '';
  const title = typedTitle || t('host.titleDefault', { name: playerName });
  const maxP = $('#hostMax') ? +$('#hostMax').value : 4;
  const mins = $('#hostDuration') ? +$('#hostDuration').value : 10;
  const size = arena ? arena.size : $('#hostSize') ? $('#hostSize').value : 'P';
  const police = $('#hostPolice') ? $('#hostPolice').value !== 'off' : true;
  const dayNight = $('#hostDayNight') ? $('#hostDayNight').value !== 'off' : true;
  const code = makeSizedRoomCode(size);
  if (!(await arenaPickerHostReady(arena))) return;
  store.set('hostIntent', { code, pass, maxP, mins, police, dayNight, title, isPublic, name: playerName, ...(arena ? { arenaId: arena.id } : {}) });
  arenaRoomReload(code, arena ? arena.id : null);
});
function fmtWait(ms) {
  if (ms < 15_000) return t('queue.etaNow');
  const s = Math.round(ms / 1000);
  if (s < 90) return t('queue.etaSec', { n: Math.ceil(s / 10) * 10 });
  return t('queue.etaMin', { n: Math.ceil(s / 60) });
}
function updateQueuePanel() {
  const q = net.queue; if (!q) return;
  const pos = $('#queuePos'); if (pos) pos.textContent = t('queue.posFmt', { n: q.pos });
  const sub = $('#queueSub'); if (sub) sub.textContent = t('queue.sub', { rooms: q.rooms, max: q.max });
  const why = $('#queueWhy'); if (why) why.textContent = t(q.max === 1 ? 'queue.whyOne' : 'queue.why', { rooms: q.rooms, max: q.max });
  const eta = $('#queueEta'); if (eta) eta.textContent = fmtWait(netQueueEta());
}
function showQueuePanel() {
  updateQueuePanel();
  showPanel('queuePanel');
}
function leaveQueue() {
  netCancelQueue();
  showPanel('hostPanel');
}
onClick('queueCancel', leaveQueue);
onClick('queueBack', leaveQueue);
onClick('queueJoin', () => { netCancelQueue(); showJoinPanel(); });

function buildInviteSeat(state, guestName) {
  const seat = document.createElement('div');
  seat.className = 'seat ' + state;
  const avatar = document.createElement('span');
  avatar.className = 'av';
  if (state === 'you') avatar.append(makeIcon('crown-simple'));
  if (state === 'taken') avatar.append(makeIcon('user'));
  const label = document.createElement('span');
  if (state === 'you') {
    const role = document.createElement('small');
    role.dataset.i18n = 'invite.youHost';
    role.textContent = t('invite.youHost');
    const name = document.createElement('span');
    if (playerName) name.textContent = playerName;
    else { name.dataset.i18n = 'board.you'; name.textContent = t('board.you'); }
    label.append(name, role);
  } else if (state === 'taken') {
    label.textContent = guestName;
  } else {
    label.dataset.i18n = 'invite.seatFree';
    label.textContent = t('invite.seatFree');
  }
  seat.append(avatar, label);
  return seat;
}
function renderInviteSeats() {
  const seatList = $('#inviteSeats'); if (!seatList) return;
  const guestNames = [...net.players.values()].map(player => player.name);
  const seats = seatStates(net.players.size + 1, net.maxPlayers);
  seatList.replaceChildren(...seats.map((state, seatIndex) => buildInviteSeat(state, guestNames[seatIndex - 1])));
}
function fillHostedRoomPanels(intent) {
  const codeTiles = $('#inviteCode');
  if (codeTiles) {
    codeTiles.replaceChildren(...[...ROOM_CODE].map(letter => {
      const tile = document.createElement('span');
      tile.textContent = letter;
      return tile;
    }));
    codeTiles.setAttribute('aria-label', ROOM_CODE);
  }
  const link = $('#inviteLink'); if (link) link.value = inviteLink();
  const nativeShare = document.body.classList.contains('touch') && typeof navigator.share === 'function';
  $('#inviteShare').classList.toggle('hidden', !nativeShare);
  $('#inviteCopy').classList.toggle('hidden', nativeShare);
  const summary = matchSummaryParts({ visibility: intent.isPublic === true ? 'public' : 'private', maxPlayers: +intent.maxP, minutes: +intent.mins }).join(' · ');
  for (const summaryId of ['#inviteSummary', '#queueSummary']) { const summaryEl = $(summaryId); if (summaryEl) summaryEl.textContent = summary; }
}
function cancelHostedGame() {
  netShutdown();
  showMenu();
}

onClick('inviteShare', () => shareInvite($('#inviteShare span')));
onClick('inviteCopy', () => copyInvite($('#inviteCopy span')));
onClick('invitePlay', () => startMatch(false));
onClick('inviteBack', cancelHostedGame);
onClick('inviteCancel', cancelHostedGame);
onClick('pauseShare', () => shareInvite($('#pauseShare')));

function showJoinPanel() {
  const intent = store.get('joinIntent', null);
  const n = $('#joinName'); if (n) n.value = playerName;
  const c = $('#joinCode'); if (c) c.value = ROOM_FROM_URL || (intent && intent.code) || '';
  const p = $('#joinPass'); if (p) p.value = intent && intent.code === ROOM_CODE ? intent.pass || '' : '';
  setJoinPasswordShown(!!(p && p.value));
  showJoinStatus('', false, 'joinCode');
  updateJoinSummary();
  showPanel('joinPanel');
}
