const ARMY_LOT_COLOR = '#45483f', ARMY_LOT_PAINT = 'rgba(240,236,210,.55)';
const ARMY_SLOT_HALF_WIDTH = 1.1 * T;

function fillArmyRect(r, color) {
  const s = armyScreenRect(r);
  ctx.fillStyle = color; ctx.fillRect(s.x, s.y, s.w, s.h);
  return s;
}
function drawArmyAvenue(avenue) {
  const s = armyScreenRect(avenue), vertical = s.h > s.w;
  const length = vertical ? s.h : s.w, centre = vertical ? s.x + s.w / 2 : s.y + s.h / 2;
  ctx.fillStyle = 'rgba(240,236,210,.30)';
  for (let along = 2 * T; along < length - 2 * T; along += T) {
    if (vertical) ctx.fillRect(centre - 1, s.y + along + 8, 2, 16);
    else ctx.fillRect(s.x + along + 8, centre - 1, 16, 2);
  }
}
function drawArmyFlagPlinth(flagpole) {
  const x = flagpole.x - camX, y = flagpole.y - camY;
  ctx.fillStyle = '#7b7d72'; ctx.beginPath(); ctx.arc(x, y, 38, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#d8d4bf'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 36, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#8d9188'; ctx.beginPath(); ctx.arc(x, y, 12, 0, TAU); ctx.fill();
}
function drawArmySlot(slot, lot, number) {
  const x = slot.x - camX, left = x - ARMY_SLOT_HALF_WIDTH, width = 2 * ARMY_SLOT_HALF_WIDTH;
  ctx.fillStyle = ARMY_LOT_COLOR; ctx.fillRect(left, lot.y, width, lot.h);
  ctx.strokeStyle = ARMY_LOT_PAINT; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(left, lot.y + 10); ctx.lineTo(left, lot.y + lot.h - 14);
  ctx.lineTo(left + width, lot.y + lot.h - 14); ctx.lineTo(left + width, lot.y + 10); ctx.stroke();
  ctx.fillStyle = '#c9b458'; ctx.fillRect(x - 18, lot.y + lot.h - 24, 36, 4);
  ctx.fillStyle = ARMY_LOT_PAINT; ctx.font = 'bold 16px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(number), x, lot.y + 18);
}
function drawArmyVehicleBay(bay, slots) {
  const lot = fillArmyRect(bay, ARMY_LOT_COLOR);
  slots.forEach((slot, index) => drawArmySlot(slot, lot, index + 1));
  if (slots.length) return;
  ctx.strokeStyle = ARMY_LOT_PAINT; ctx.lineWidth = 2;
  for (let x = lot.x; x <= lot.x + lot.w; x += T) {
    ctx.beginPath(); ctx.moveTo(x, lot.y + T); ctx.lineTo(x, lot.y + lot.h - T); ctx.stroke();
  }
}
function drawArmyHelipad(helipad) {
  const pad = fillArmyRect(helipad, '#6c6e66');
  const padX = pad.x + pad.w / 2, padY = pad.y + pad.h / 2, padR = Math.min(pad.w, pad.h) * 0.4;
  ctx.fillStyle = '#7f8178'; ctx.beginPath(); ctx.arc(padX, padY, padR, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#e8d24a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(padX, padY, padR - 4, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#f2f0e4'; ctx.font = 'bold 44px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('H', padX, padY + 2);
}
function drawArmyBooth(booth) {
  const boothX = booth.x - camX, boothY = booth.y - camY;
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(boothX - 7, boothY - 6, 18, 18);
  ctx.fillStyle = '#d8d4bf'; ctx.fillRect(boothX - 9, boothY - 9, 18, 18);
  ctx.fillStyle = '#4c5a3a'; ctx.fillRect(boothX - 9, boothY - 9, 18, 4);
  ctx.fillStyle = 'rgba(150,210,235,.55)'; ctx.fillRect(boothX - 6, boothY - 2, 12, 5);
}
function armyLabelX(lm, centreX) {
  if (!ARMY_BASE.full || Math.floor(lm.gate.y / T) !== lm.y0) return centreX;
  const west = lm.x0 * T - camX, east = (lm.x1 + 1) * T - camX, gateX = lm.gate.x - camX;
  return gateX - west > east - gateX ? (west + gateX - HALF_ROAD) / 2 : (gateX + HALF_ROAD + east) / 2;
}
