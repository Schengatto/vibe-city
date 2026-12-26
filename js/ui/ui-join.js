function setJoinPasswordShown(shown) {
  const passField = $('#joinPassField'); if (passField) passField.classList.toggle('hidden', !shown);
  const passToggle = $('#joinPassToggle'); if (passToggle) passToggle.classList.toggle('hidden', shown);
}
let joinInvite = { code: null, arenaId: null };
function revealJoinPassword() {
  setJoinPasswordShown(true);
  const passInput = $('#joinPass'); if (passInput) passInput.focus();
}
function showJoinStatus(text, isError, fieldId) {
  const joinStatus = $('#joinStatus'); if (!joinStatus) return;
  const fieldInput = $('#' + fieldId);
  if (fieldInput) fieldInput.parentNode.appendChild(joinStatus);
  joinStatus.textContent = text;
  joinStatus.classList.toggle('err', isError);
  const codeInput = $('#joinCode'); if (codeInput) codeInput.classList.toggle('bad', isError && fieldId === 'joinCode');
}
function reportJoinError(err) {
  const passInput = $('#joinPass');
  const messageKey = joinErrorKey(err, !!(passInput && passInput.value));
  if (err === 'pass') revealJoinPassword();
  showJoinStatus(messageKey ? t(messageKey) : netErrText(err), true, err === 'pass' ? 'joinPass' : 'joinCode');
}
function updateJoinSummary() {
  const summary = $('#joinSummary'); if (!summary) return;
  const code = ($('#joinCode') ? $('#joinCode').value : '').trim().toUpperCase();
  summary.textContent = '';
  if (!code) return;
  const codeText = document.createElement('b');
  codeText.textContent = code;
  summary.append(t('join.room') + ' ', codeText);
}
onClick('joinPassToggle', revealJoinPassword);
{
  const joinCodeInput = $('#joinCode');
  if (joinCodeInput) joinCodeInput.addEventListener('input', updateJoinSummary);
}
onClick('joinGo', () => {
  const name = $('#joinName') ? $('#joinName').value.trim() : playerName;
  const code = ($('#joinCode') ? $('#joinCode').value : '').trim().toUpperCase();
  const pass = $('#joinPass') ? $('#joinPass').value : '';
  if (!name) { const n = $('#joinName'); if (n) { n.focus(); n.placeholder = t('name.required'); } return; }
  if (!/^[A-Z0-9]{4,12}$/.test(code)) { showJoinStatus(t('join.badCode'), true, 'joinCode'); return; }
  playerName = name; store.set('name', playerName);
  const inviteArenaId = joinInvite.code === code ? joinInvite.arenaId : null;
  if (code !== ROOM_CODE || (inviteArenaId && inviteArenaId !== ACTIVE_ARENA_ID) || activeRaceMap()) {
    store.set('joinIntent', { code, pass });
    arenaRoomReload(code, inviteArenaId);
    return;
  }
  store.set('joinIntent', null);
  showJoinStatus(t('join.connecting'), false, 'joinCode');
  netJoin(code, pass, err => {
    if (err) { reportJoinError(err); return; }
    startMatch();
  });
});
function joinFromHub() {
  const rawCode = $('#mpJoinCode').value;
  const code = parseInviteCode(rawCode);
  showJoinPanel();
  if (code === null) {
    $('#joinCode').value = rawCode;
    $('#joinStatus').textContent = t('join.badCode');
    return;
  }
  const linkArenaId = parseInviteArena(rawCode);
  if (linkArenaId) joinInvite = { code, arenaId: linkArenaId };
  $('#joinCode').value = code;
  $('#joinGo').onclick();
}
onClick('mpJoinGo', joinFromHub);
{
  const hubCodeInput = $('#mpJoinCode');
  if (hubCodeInput) {
    hubCodeInput.addEventListener('keydown', e => { if (e.key === 'Enter') joinFromHub(); });
    hubCodeInput.addEventListener('paste', e => {
      e.preventDefault();
      const pasted = e.clipboardData.getData('text');
      joinInvite = { code: parseInviteCode(pasted), arenaId: parseInviteArena(pasted) };
      hubCodeInput.value = parseInviteCode(pasted) || pasted;
    });
  }
}
for (const id of ['joinCode', 'joinPass', 'joinName']) {
  const el = $('#' + id);
  if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $('#joinGo'); if (b) b.onclick(); } });
}
