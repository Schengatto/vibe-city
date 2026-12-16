const TRUCKER_LOAD_COLOR = '#ffd23a';
const TRUCKER_HAUL_COLOR = '#ff9a2e';
const truckerGuideColor = () => trucker.phase === 'load' ? TRUCKER_LOAD_COLOR : TRUCKER_HAUL_COLOR;

function truckerGuideLabel() {
  if (trucker.phase === 'load') return t('trucker.load');
  const key = trucker.urgent ? 'trucker.deliverUrgent' : 'trucker.deliver';
  return t(key, { cargo: truckerCargoName(), integrity: Math.round(trucker.integrity), s: Math.ceil(Math.max(0, trucker.timer) / 60) });
}

function drawTruckerGuide() {
  if (!truckerActive()) return;
  drawGuide(truckerTarget(), truckerGuideColor(), truckerGuideLabel());
}
