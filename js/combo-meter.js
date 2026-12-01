const COMBO_PULSE_MS = 300;
const COMBO_BREAK_BANNER_MS = 1500;
const COMBO_SHAKE_MS = 400;

let comboBannerTimer = null;

function comboMeterModel(state) {
  if (!state) return { visible: false, label: '', pipsFilled: 0, pipsTotal: 0, max: false, nextIn: 0, nextMultiplier: 0 };
  const multiplier = Math.min(state.multiplier, COMBO_MAX);
  const label = t('combo.x', { n: multiplier });
  if (multiplier >= COMBO_MAX) return { visible: true, label, pipsFilled: 0, pipsTotal: 0, max: true, nextIn: 0, nextMultiplier: 0 };
  const stepStart = COMBO_STEPS[multiplier - 1];
  const stepEnd = COMBO_STEPS[multiplier];
  return {
    visible: true, label, pipsFilled: state.streak - stepStart, pipsTotal: stepEnd - stepStart,
    max: false, nextIn: stepEnd - state.streak, nextMultiplier: multiplier + 1,
  };
}

function comboCurrentModel() {
  return comboMeterModel(comboActive() ? comboRun : null);
}

function comboSpan(className, text) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}

function comboPipsText(model) {
  return '▰'.repeat(model.pipsFilled) + '▱'.repeat(model.pipsTotal - model.pipsFilled);
}

function comboMeterParts(model) {
  const parts = [comboSpan('combo-label', t('combo.label')), comboSpan('combo-x', model.label)];
  if (model.max) return parts.concat(comboSpan('combo-max', t('combo.max')));
  const nextText = t('combo.next', { n: model.nextMultiplier, jobs: model.nextIn });
  return parts.concat(comboSpan('combo-pips', comboPipsText(model)), comboSpan('combo-next', nextText));
}

function comboClearBanner(meter) {
  if (comboBannerTimer) clearTimeout(comboBannerTimer);
  comboBannerTimer = null;
  meter.classList.remove('broken');
}

function comboRenderMeter() {
  const meter = $('#comboMeter'); if (!meter) return;
  const model = comboCurrentModel();
  comboClearBanner(meter);
  meter.classList.toggle('hidden', !model.visible);
  meter.classList.toggle('max', model.max);
  if (!model.visible) return;
  meter.replaceChildren(...comboMeterParts(model));
}

function comboRestartAnimation(meter, className, durationMs) {
  meter.classList.remove(className);
  void meter.offsetWidth;
  meter.classList.add(className);
  setTimeout(() => meter.classList.remove(className), durationMs);
}

function comboBreakText(reason, lostMultiplier) {
  const head = t('combo.broken') + ' · ' + t('combo.reason.' + reason);
  if (!(lostMultiplier > 1)) return head;
  return head + '  ' + t('combo.x', { n: lostMultiplier }) + ' → ' + t('combo.x', { n: 1 });
}

function comboShowBreak(reason, lostMultiplier) {
  const meter = $('#comboMeter'); if (!meter || !comboActive()) return;
  comboRenderMeter();
  meter.classList.add('broken');
  meter.replaceChildren(comboSpan('combo-broken', comboBreakText(reason, lostMultiplier)));
  comboRestartAnimation(meter, 'shake', COMBO_SHAKE_MS);
  comboBannerTimer = setTimeout(comboRenderMeter, COMBO_BREAK_BANNER_MS);
}

function comboShowStepUp(multiplier) {
  comboRenderMeter();
  const meter = $('#comboMeter'); if (!meter || !comboActive()) return;
  comboRestartAnimation(meter, 'pulse', COMBO_PULSE_MS);
  sfx.coin();
  toast(t('combo.up', { n: multiplier }));
}

gameEvents.on('run:start', comboRenderMeter);
gameEvents.on('run:end', comboRenderMeter);
gameEvents.on('job:complete', comboRenderMeter);
gameEvents.on('combo:change', payload => comboShowStepUp(payload.multiplier));
gameEvents.on('combo:break', payload => comboShowBreak(payload.reason, payload.multiplier));
