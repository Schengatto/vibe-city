function carEquipmentText(car, touch) {
  if (!car) return '';
  const parts = [];
  if ((car.gunAmmo | 0) > 0) parts.push(t('hud.carGun', { n: car.gunAmmo | 0 }));
  if ((car.oil | 0) > 0) parts.push(t(touch ? 'hud.carOil' : 'hud.carOilKey', { n: car.oil | 0 }));
  return parts.join('  ');
}

function updateCarEquipment() {
  const el = $('#carEquip'); if (!el) return;
  const text = carEquipmentText(player.car, usingTouch);
  el.classList.toggle('hidden', text === '');
  const oilButton = $('#btnOil');
  if (oilButton) oilButton.classList.toggle('hidden', !(player.car && (player.car.oil | 0) > 0));
  if (el.textContent !== text) el.textContent = text;
}
