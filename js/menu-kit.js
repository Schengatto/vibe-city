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
    button.addEventListener('click', () => setSegmentValue(inputId, button.dataset.value));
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
  return parts;
}

const INVITE_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;

function parseInviteCode(text) {
  const roomMatch = /room=([^&#\s]*)/i.exec(text);
  const code = (roomMatch ? roomMatch[1] : text).replace(/\s+/g, '').toUpperCase();
  return INVITE_CODE_PATTERN.test(code) ? code : null;
}

if (typeof module !== 'undefined') module.exports = { makeIcon, parseInviteCode, setSegmentValue, syncSegmentedControl, bindSegmentedControls, matchSummaryParts };
