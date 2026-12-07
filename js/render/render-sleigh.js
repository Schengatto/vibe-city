const SLEIGH_RUNNER_COLOR = '#d8b13a';
const SLEIGH_REINDEER_COLOR = '#7a4a26';
const SLEIGH_NOSE_COLOR = '#ff2a2a';
const SLEIGH_SACK_COLOR = '#6a4a2a';
const SLEIGH_REINDEER_SLOTS = [-6, 6];

function drawSleighRunners(hw, hh) {
  ctx.fillStyle = SLEIGH_RUNNER_COLOR;
  roundRect(-hw, -hh, hw * 2, 3, 1.5); ctx.fill();
  roundRect(-hw, hh - 3, hw * 2, 3, 1.5); ctx.fill();
}

function drawSleighBody(c, hw, hh) {
  const bodyLength = c.w * 0.6;
  ctx.fillStyle = c.color; roundRect(-hw + 2, -hh + 3, bodyLength, c.h - 6, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1.2; roundRect(-hw + 2, -hh + 3, bodyLength, c.h - 6, 5); ctx.stroke();
  ctx.fillStyle = SLEIGH_SACK_COLOR; ctx.beginPath(); ctx.ellipse(-hw + 9, 0, 7, 6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#2f9a4a'; ctx.fillRect(-hw + 6, -2, 6, 4);
  ctx.fillStyle = '#ffd23a'; ctx.fillRect(-hw + 8.5, -2, 1.2, 4);
}

function drawSleighReindeer(hw, slotY, isLead) {
  const bodyX = hw - 12;
  ctx.fillStyle = SLEIGH_REINDEER_COLOR;
  ctx.beginPath(); ctx.ellipse(bodyX, slotY, 8, 3.6, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(hw - 5, slotY, 3, 2.4, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3d2814'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(hw - 6, slotY - 2); ctx.lineTo(hw - 9, slotY - 5);
  ctx.moveTo(hw - 6, slotY + 2); ctx.lineTo(hw - 9, slotY + 5);
  ctx.stroke();
  if (!isLead) return;
  ctx.fillStyle = SLEIGH_NOSE_COLOR; ctx.beginPath(); ctx.arc(hw - 3, slotY, 1.4, 0, TAU); ctx.fill();
}

function drawSleighDriver(hw) {
  drawPerson(-hw * 0.1, 0, 0, 0, { ...playerOutfit(player), skin: player.skin });
}

function drawSleigh(c) {
  const x = c.x - camX, y = c.y - camY;
  drawVehicleShadow(x, y, c.angle, c.w / 2, c.h / 2, 6);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(c.angle);
  const hw = c.w / 2, hh = c.h / 2;
  drawSleighRunners(hw, hh);
  drawSleighBody(c, hw, hh);
  SLEIGH_REINDEER_SLOTS.forEach((slotY, index) => drawSleighReindeer(hw, slotY, index === 0));
  if (c.driver === 'player') drawSleighDriver(hw);
  ctx.restore();
  if (c.burning) drawCarFlames(c);
}
