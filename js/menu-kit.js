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

if (typeof module !== 'undefined') module.exports = { makeIcon, setSegmentValue, syncSegmentedControl, bindSegmentedControls };
