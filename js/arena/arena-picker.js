let arenaPickerArenas = [];
let arenaPickerSizeBeforePick = null;

function arenaPickerEntries(payload) {
  if (!payload || payload.ok !== true || !Array.isArray(payload.arenas)) return [];
  return payload.arenas.filter(arena => !!arena && typeof arena.id === 'string' && ARENA_ROOM_ID_PATTERN.test(arena.id)
    && typeof arena.name === 'string' && /^[PMG]$/.test(arena.size));
}

function arenaPickerOption(value, text) {
  const option = document.createElement('option');
  option.value = value;
  option.text = text;
  return option;
}

function arenaPickerOptions(arenas) {
  const randomCity = arenaPickerOption('', t('host.arenaRandom'));
  randomCity.dataset.i18n = 'host.arenaRandom';
  return [randomCity, ...arenas.map(arena => arenaPickerOption(arena.id, arena.name + ' · ' + t(publicGameSizeKey(arena.size))))];
}

async function arenaPickerDownload() {
  const base = runApiBase();
  if (!base) return [];
  try {
    const response = await fetch(base + '/arenas', { cache: 'no-store' });
    return response.ok ? arenaPickerEntries(await response.json()) : [];
  } catch {
    return [];
  }
}

async function arenaPickerOpen() {
  const select = $('#hostArena');
  if (!select || !ARENA_EDITOR_ENABLED) return;
  arenaPickerArenas = await arenaPickerDownload();
  const selectedId = select.value;
  select.replaceChildren(...arenaPickerOptions(arenaPickerArenas));
  select.value = arenaPickerArenas.some(arena => arena.id === selectedId) ? selectedId : '';
  arenaPickerSync();
}

function arenaPickerSelected() {
  const select = $('#hostArena');
  return select && ARENA_EDITOR_ENABLED ? arenaPickerArenas.find(arena => arena.id === select.value) || null : null;
}

function arenaPickerLockSize(locked) {
  const sizeField = $('#hostSizeField');
  if (!sizeField) return;
  sizeField.classList.toggle('dim', locked);
  const sizeSegment = sizeField.querySelector('.seg');
  if (sizeSegment) sizeSegment.setAttribute('aria-disabled', String(locked));
}

function arenaPickerSync() {
  const arena = arenaPickerSelected();
  arenaPickerLockSize(!!arena);
  if (arena) {
    if (arenaPickerSizeBeforePick === null) arenaPickerSizeBeforePick = $('#hostSize').value;
    setSegmentValue('hostSize', arena.size);
    return;
  }
  if (arenaPickerSizeBeforePick === null) return;
  setSegmentValue('hostSize', arenaPickerSizeBeforePick);
  arenaPickerSizeBeforePick = null;
}

function arenaPickerShowStatus(text) {
  const status = $('#hostStatus');
  if (status) status.textContent = text;
}

async function arenaPickerFetch(arenaId) {
  const goButton = $('#hostGo');
  if (goButton) goButton.disabled = true;
  const result = await arenaRoomFetch(arenaId);
  if (goButton) goButton.disabled = false;
  if (!result.ok) arenaPickerShowStatus(netErrText(result.error));
  return result.ok;
}

function arenaPickerStillPicked(arenaId) {
  const panel = $('#hostPanel'), select = $('#hostArena');
  return !!panel && !panel.classList.contains('hidden') && !!select && select.value === arenaId;
}

async function arenaPickerHostReady(arena) {
  arenaPickerShowStatus(t('host.creating'));
  if (!arena || !(await arenaPickerFetch(arena.id))) return !arena;
  if (arenaPickerStillPicked(arena.id)) return true;
  arenaPickerShowStatus('');
  return false;
}

function arenaPickerHostFailed(error) {
  store.set('hostIntent', null);
  const hostButton = $('#mpHostBtn');
  if (hostButton && hostButton.onclick) hostButton.onclick();
  else showPanel('hostPanel');
  arenaPickerShowStatus(netErrText(error));
}

function arenaPickerResumeHost() {
  if (ARENA_ROOM_BOOT.state === 'bad') { arenaPickerHostFailed('arenabad'); return; }
  showPanel('hostPanel');
  arenaPickerShowStatus(t('host.creating'));
  arenaRoomFetch(ARENA_ROOM_BOOT.id).then(result => {
    if (result.ok) location.reload();
    else arenaPickerHostFailed(result.error);
  });
}

{
  const arenaSelect = $('#hostArena');
  if (arenaSelect) arenaSelect.addEventListener('change', arenaPickerSync);
}
