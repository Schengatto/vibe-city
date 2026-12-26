function stopPublicGamesPolling() {
  publicGamesEpoch++;
  clearInterval(publicGamesFetchTimer);
  clearInterval(publicGamesTickTimer);
  publicGamesFetchTimer = null;
  publicGamesTickTimer = null;
  publicGamesFetching = false;
}
function startPublicGamesPolling() {
  stopPublicGamesPolling();
  publicGamesJoining = false;
  publicGamesList = [];
  publicGamesFetchedAtMs = 0;
  publicGamesFailed = false;
  publicGamesRenderedKey = null;
  renderPublicGames();
  fetchPublicGames();
  publicGamesFetchTimer = setInterval(fetchPublicGames, PUBLIC_GAMES_POLL_MS);
  publicGamesTickTimer = setInterval(renderPublicGames, PUBLIC_GAMES_TICK_MS);
}
function isRenderablePublicRoom(room) {
  return !!room && PUBLIC_ROOM_CODE_PATTERN.test(room.code) && Number.isFinite(room.players) &&
    Number.isFinite(room.max) && (room.leftSec === null || Number.isInteger(room.leftSec));
}
async function fetchPublicGames() {
  if (publicGamesFetching) return;
  const epoch = publicGamesEpoch;
  publicGamesFetching = true;
  try {
    const fetchStartedAt = performance.now();
    const res = await fetch(publicRoomsUrl(netServerUrl()), { cache: 'no-store', signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(PUBLIC_GAMES_POLL_MS) : undefined });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    publicGamesFetchDurations = recentFetchDurations(publicGamesFetchDurations, performance.now() - fetchStartedAt);
    const data = await res.json();
    if (epoch !== publicGamesEpoch) return;
    publicGamesList = (Array.isArray(data.rooms) ? data.rooms : []).filter(isRenderablePublicRoom);
    publicGamesFetchedAtMs = Date.now();
    publicGamesFailed = false;
  } catch (e) {
    if (epoch !== publicGamesEpoch) return;
    publicGamesFailed = true;
  } finally {
    if (epoch === publicGamesEpoch) { publicGamesFetching = false; renderPublicGames(); }
  }
}
function publicGamesElapsedSec() {
  return Math.max(0, Math.floor((Date.now() - publicGamesFetchedAtMs) / 1000));
}
function setPublicGameTime(cell, leftSec) {
  cell.textContent = publicEndsText(leftSec);
  cell.className = 'tm' + (isTimeLeftLow(leftSec) ? ' low' : '');
}
function publicGamePingMs(room) {
  return estimatedHostPingMs(ownRttEstimateMs(publicGamesFetchDurations), publicRoomHostRttMs(room));
}
function setPublicGamePing(cell, room) {
  const ms = publicGamePingMs(room);
  const badge = document.createElement('span');
  badge.className = ('ping ' + pingBandClass(ms)).trim();
  badge.append(document.createElement('i'), document.createTextNode(formatPingEstimate(ms)));
  cell.className = 'pg';
  cell.title = t('pub.pingTitle');
  cell.replaceChildren(badge);
}
function buildPublicGameRow(room) {
  const row = document.createElement('tr');
  const isFull = isPublicRoomFull(room);
  if (isFull) row.className = 'full';
  const nameCell = document.createElement('td');
  nameCell.className = 'nm';
  nameCell.textContent = room.title;
  const playersCell = document.createElement('td');
  playersCell.className = 'pl';
  playersCell.textContent = publicSeatsText(room);
  const sizeCell = document.createElement('td');
  sizeCell.textContent = t(publicGameSizeKey(room.code));
  const timeCell = document.createElement('td');
  setPublicGameTime(timeCell, room.leftSec);
  const pingCell = document.createElement('td');
  setPublicGamePing(pingCell, room);
  const joinCell = document.createElement('td');
  const joinButton = document.createElement('button');
  joinButton.className = 'pubjoin';
  joinButton.textContent = t(isFull ? 'pub.full' : 'pub.join');
  joinButton.disabled = isFull;
  joinButton.onclick = () => joinPublicGame(room.code);
  joinCell.appendChild(joinButton);
  row.append(nameCell, playersCell, sizeCell, timeCell, pingCell, joinCell);
  return row;
}
function fillPublicGamePick(room) {
  $('#pubPickName').textContent = room.title;
  $('#pubPickPlayers').textContent = publicSeatsText(room);
  $('#pubPickSize').textContent = t(publicGameSizeKey(room.code));
  setPublicGameTime($('#pubPickTime'), room.leftSec);
  setPublicGamePing($('#pubPickPing'), room);
  $('#pubPickJoin').onclick = () => joinPublicGame(room.code);
}
function renderPublicGames() {
  renderPublicArenaButton(publicGamesList, publicGamesFetchedAtMs > 0 || publicGamesFailed, publicGamesElapsedSec());
  const table = $('#pubTable'), body = $('#pubTable tbody'), msg = $('#pubMsg'), count = $('#pubCount');
  const empty = $('#pubEmpty'), loading = $('#pubLoading'), pick = $('#pubPick'), listHead = $('#pubListHead'), foot = $('#pubFoot');
  if (!table || !body || !msg || !count || !empty || !loading || !pick || !listHead || !foot) return;
  const loaded = publicGamesFetchedAtMs > 0 && !publicGamesFailed;
  const elapsedSec = publicGamesElapsedSec();
  const rooms = loaded ? visiblePublicRooms(publicGamesList, elapsedSec) : [];
  const pickedRoom = pickRecommendedGame(rooms, publicGamePingMs);
  const otherRooms = rooms.filter(room => room !== pickedRoom);
  msg.classList.toggle('hidden', !publicGamesFailed);
  loading.classList.toggle('hidden', loaded || publicGamesFailed);
  foot.classList.toggle('hidden', !loaded);
  $('#pubRefresh').disabled = !loaded && !publicGamesFailed;
  count.textContent = loaded ? t(rooms.length === 1 ? 'pub.countOne' : 'pub.count', { n: rooms.length }) : '';
  pick.classList.toggle('hidden', !pickedRoom);
  if (pickedRoom) fillPublicGamePick(pickedRoom);
  $('#pubListTitle').textContent = t(pickedRoom ? 'pub.others' : 'pub.all');
  listHead.classList.toggle('hidden', otherRooms.length === 0);
  table.classList.toggle('hidden', otherRooms.length === 0);
  empty.classList.toggle('hidden', !loaded || rooms.length > 0);
  const renderedKey = otherRooms.map(room => room.code + ':' + room.players + '/' + room.max).join('|');
  if (renderedKey !== publicGamesRenderedKey) {
    body.replaceChildren(...otherRooms.map(buildPublicGameRow));
    publicGamesRenderedKey = renderedKey;
  } else {
    otherRooms.forEach((room, index) => {
      setPublicGameTime(body.rows[index].cells[3], room.leftSec);
      setPublicGamePing(body.rows[index].cells[4], room);
    });
  }
}
function publicGameArenaId(code) {
  const room = publicGamesList.find(entry => entry.code === code);
  return (room && room.arenaId) || null;
}
function joinPublicGame(code) {
  if (publicGamesJoining || !PUBLIC_ROOM_CODE_PATTERN.test(code)) return;
  publicGamesJoining = true;
  if (code !== ROOM_CODE || activeRaceMap()) {
    arenaRoomRejoin(code, '', publicGameArenaId(code));
    return;
  }
  stopPublicGamesPolling();
  showJoinPanel();
  const joinCodeInput = $('#joinCode'); if (joinCodeInput) joinCodeInput.value = code;
  if (!playerName) {
    publicGamesJoining = false;
    const joinNameInput = $('#joinName'); if (joinNameInput) joinNameInput.focus();
    return;
  }
  showJoinStatus(t('join.connecting'), false, 'joinCode');
  netJoin(code, '', err => {
    publicGamesJoining = false;
    if (err) { reportJoinError(err); return; }
    startMatch();
  });
}
onClick('mpArenaBtn', joinPublicArena);
onClick('goNextRound', playNextArenaRound);
onClick('pubRefresh', fetchPublicGames);
onClick('pubRetry', fetchPublicGames);
