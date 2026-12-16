const TRUCKER_LOAD_COLOR = '#ffd23a';
const TRUCKER_HAUL_COLOR = '#ff9a2e';
const truckerGuideColor = () => trucker.phase === 'load' ? TRUCKER_LOAD_COLOR : TRUCKER_HAUL_COLOR;

function truckerGuideLabel() {
  if (trucker.phase === 'load') return t('trucker.load');
  return t('trucker.deliver', { cargo: truckerCargoName(), integrity: Math.round(trucker.integrity) });
}

function drawTruckerGuide() {
  if (!truckerActive()) return;
  drawGuide(truckerTarget(), truckerGuideColor(), truckerGuideLabel());
}
