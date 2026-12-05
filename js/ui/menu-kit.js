const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

function makeIcon(name, className) {
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  svg.setAttribute('class', className ? 'ico ' + className : 'ico');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NAMESPACE, 'use');
  use.setAttribute('href', '#ph-' + name);
  svg.appendChild(use);
  return svg;
}

function syncSegmentedControl(inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const buttons = document.querySelectorAll('.seg[data-input="' + inputId + '"] button[data-value]');
  for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.value === input.value ? 'true' : 'false');
}

function setSegmentValue(inputId, value) {
  const input = document.getElementById(inputId);
  if (!input) return;
  input.value = value;
  syncSegmentedControl(inputId);
  input.dispatchEvent(new Event('change'));
}

function bindSegmentedControls() {
  for (const button of document.querySelectorAll('.seg[data-input] button[data-value]')) {
    const inputId = button.closest('.seg').dataset.input;
    button.addEventListener('click', () => {
      if (button.closest('.seg').getAttribute('aria-disabled') !== 'true') setSegmentValue(inputId, button.dataset.value);
    });
  }
}

const SUMMARY_SIZE_KEYS = { P: 'sum.sizeP', M: 'sum.sizeM', G: 'sum.sizeG' };

function matchSummaryParts(options) {
  const parts = [];
  if (options.visibility !== undefined) parts.push(t(options.visibility === 'private' ? 'sum.private' : 'sum.public'));
  if (options.maxPlayers !== undefined) parts.push(t('sum.players', { n: options.maxPlayers }));
  if (options.police !== undefined) parts.push(t(options.police ? 'sum.policeOn' : 'sum.policeOff'));
  if (options.violence !== undefined) parts.push(t(options.violence ? 'sum.violenceOn' : 'sum.violenceOff'));
  if (options.minutes !== undefined) parts.push(options.minutes > 0 ? t('sum.minutes', { n: options.minutes }) : t('sum.noLimit'));
  if (options.size !== undefined) parts.push(t(SUMMARY_SIZE_KEYS[options.size]));
  if (options.dayNight !== undefined) parts.push(t(options.dayNight ? 'sum.dayNightOn' : 'sum.dayNightOff'));
  if (options.mutatorCount > 0) parts.push(options.mutatorCount === 1 ? t('sum.mutatorsOne') : t('sum.mutators', { n: options.mutatorCount }));
  if (parts.length) parts[0] = parts[0].charAt(0).toLocaleUpperCase() + parts[0].slice(1);
  return parts;
}

const INVITE_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;

function parseInviteCode(text) {
  const roomMatch = /room=([^&#\s]*)/i.exec(text);
  const code = (roomMatch ? roomMatch[1] : text).replace(/\s+/g, '').toUpperCase();
  return INVITE_CODE_PATTERN.test(code) ? code : null;
}

function parseInviteArena(text) {
  const arenaMatch = /[#&]arena=([0-9a-z]{12})(?![^&#\s])/.exec(text);
  return arenaMatch ? arenaMatch[1] : null;
}

const PLAYER_NAME_MAX = 14;

function validatePlayerName(raw) {
  const name = String(raw || '').trim().slice(0, PLAYER_NAME_MAX).trim();
  return name ? { ok: true, name, errorKey: null } : { ok: false, name: '', errorKey: 'name.required' };
}

function nameCounterText(value) {
  return String(value || '').length + '/' + PLAYER_NAME_MAX;
}

function refreshNameField(inputId, countId, errorId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const count = document.getElementById(countId);
  if (count) count.textContent = nameCounterText(input.value);
  input.removeAttribute('aria-invalid');
  input.classList.remove('invalid');
  const error = document.getElementById(errorId);
  if (error) error.hidden = true;
}

function bindNameField(inputId, countId, errorId) {
  const input = document.getElementById(inputId);
  if (input) input.addEventListener('input', () => refreshNameField(inputId, countId, errorId));
}

function showNameError(inputId, errorId, key) {
  const input = document.getElementById(inputId);
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.classList.add('invalid');
  }
  const error = document.getElementById(errorId);
  if (!error) return;
  const message = document.createElement('span');
  message.setAttribute('data-i18n', key);
  message.textContent = t(key);
  error.replaceChildren(makeIcon('warning-circle'), message);
  error.hidden = false;
}

function seatStates(count, max) {
  const occupiedSeats = Math.min(Math.max(count, 1), max);
  return Array.from({ length: max }, (_, seatIndex) => seatIndex === 0 ? 'you' : seatIndex < occupiedSeats ? 'taken' : 'free');
}

const JOIN_ERROR_KEYS = { full: 'join.full', notfound: 'join.notFound', badcode: 'join.badCode' };

function joinErrorKey(errCode, passwordTyped) {
  if (errCode === 'pass') return passwordTyped ? 'join.passWrong' : 'join.passNeeded';
  return JOIN_ERROR_KEYS[errCode] || null;
}

const SETTINGS_PENDING_KEYS = { name: 'set.pendingName', lang: 'set.pendingLang', audio: 'set.pendingAudio', music: 'set.pendingMusic', stats: 'set.pendingStats' };

function pendingSettingsKeys(saved, draft) {
  const changed = {
    name: String(saved.name || '').trim() !== String(draft.name || '').trim(),
    lang: saved.lang !== draft.lang,
    audio: saved.audio !== draft.audio,
    music: saved.music !== draft.music,
    stats: saved.stats !== draft.stats,
  };
  return Object.keys(SETTINGS_PENDING_KEYS).filter(field => changed[field]).map(field => SETTINGS_PENDING_KEYS[field]);
}

if (typeof module !== 'undefined') module.exports = {
  makeIcon, parseInviteCode, setSegmentValue, syncSegmentedControl, bindSegmentedControls, matchSummaryParts,
  PLAYER_NAME_MAX, validatePlayerName, nameCounterText, refreshNameField, bindNameField, showNameError, seatStates, joinErrorKey,
  pendingSettingsKeys,
};
