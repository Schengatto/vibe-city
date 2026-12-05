const _loadIntent = store.get('loadIntent', null);
const _save = store.get('save', null);
const _hostIntent = store.get('hostIntent', null);
const _spIntent = store.get('spIntent', null);
const _joinIntent = store.get('joinIntent', null);
let pendingChallengeLink = null;
if (parseHashParams(location.hash).has(CHALLENGE_FRAGMENT_KEY)) {
  const rawChallengeLink = challengeLinkFromHash(location.hash);
  history.replaceState(null, '', location.pathname + location.search + hashWithout(location.hash, CHALLENGE_FRAGMENT_KEY));
  const decodedChallengeLink = rawChallengeLink ? decodeChallengeLink(rawChallengeLink, Date.now()) : null;
  if (decodedChallengeLink && decodedChallengeLink.ok) pendingChallengeLink = decodedChallengeLink.link;
  else toast(t('ch.invalid'));
}
const _hostIntentHere = !!_hostIntent && ROOM_FROM_URL === _hostIntent.code;
if ((ARENA_ROOM_BOOT.state === 'missing' || ARENA_ROOM_BOOT.state === 'bad') && _hostIntentHere) arenaPickerResumeHost();
else if (ARENA_ROOM_BOOT.state === 'missing' || ARENA_ROOM_BOOT.state === 'bad') arenaRoomBoot();
else if (_spIntent && ROOM_FROM_URL === _spIntent.code) {
  store.set('spIntent', null);
  history.replaceState(null, '', location.pathname + location.search);
  if (_spIntent.name) { playerName = _spIntent.name; store.set('name', playerName); }
  runConfig = _spIntent.runConfig || null;
  gameMinutes = _spIntent.mins | 0;
  if (!runConfig) store.set('minutes', gameMinutes);
  violenceOn = _spIntent.violence !== false;
  dayNightOn = _spIntent.dayNight !== false;
  applyMutators(runConfig ? (runConfig.mutators || []) : (_spIntent.mutators || []));
  startMatch(false);
}
else if (_loadIntent && _save && _save.code && ROOM_FROM_URL === _save.code) {
  store.set('loadIntent', null);
  history.replaceState(null, '', location.pathname + location.search);
  if (applySave(_save)) startMatch(true);
  else showMenu();
}
else if (_hostIntentHere && (_hostIntent.arenaId || null) !== ACTIVE_ARENA_ID) arenaRoomReload(_hostIntent.code, _hostIntent.arenaId || null);
else if (_hostIntentHere) {
  store.set('hostIntent', null);
  if (_hostIntent.name) { playerName = _hostIntent.name; store.set('name', playerName); }
  gameMinutes = _hostIntent.mins;
  showPanel('invitePanel');
  fillHostedRoomPanels(_hostIntent);
  netStartHost(_hostIntent.pass, _hostIntent.maxP, _hostIntent.police !== false, err => {
    if (err) {
      showPanel('hostPanel');
      const st = $('#hostStatus'); if (st) st.textContent = netErrText(err);
      return;
    }
    showPanel('invitePanel');
    netRefreshBadge();
  }, { title: _hostIntent.title, isPublic: _hostIntent.isPublic === true, dayNight: _hostIntent.dayNight !== false });
  renderInviteSeats();
}
else if (_joinIntent && _joinIntent.auto && ROOM_FROM_URL === _joinIntent.code && playerName) {
  store.set('joinIntent', null);
  showJoinPanel();
  showJoinStatus(t('join.connecting'), false, 'joinCode');
  netJoin(_joinIntent.code, _joinIntent.pass || '', err => {
    if (err) { reportJoinError(err); return; }
    startMatch();
  });
}
else if (pendingChallengeLink) routeToChallengeLink();
else if (ROOM_FROM_URL) showJoinPanel();
else if (playerName) showMenu();
else { showPanel('namePanel'); if (nameInput) nameInput.focus(); }

updateHiScore();
