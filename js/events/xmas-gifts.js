const GIFT_RETRY_FRAMES = 60;
const GIFT_GLOW_RADIUS = 70;
const GIFT_GUIDE_COLOR = '#ffd23a';
const GIFT_DOOR_OFFSETS = [
  b => ({ x: (b.x0 + b.x1) / 2 + 0.5, y: b.y1 + 1.5 }),
  b => ({ x: b.x1 + 1.5, y: (b.y0 + b.y1) / 2 + 0.5 }),
  b => ({ x: b.x0 - 0.5, y: (b.y0 + b.y1) / 2 + 0.5 }),
  b => ({ x: (b.x0 + b.x1) / 2 + 0.5, y: b.y0 - 0.5 }),
];

const gifts = { door: null, timer: 0, timerTotal: 0, distance: 0, waitCd: 0, delivered: 0, missed: 0 };

function resetGifts() {
  Object.assign(gifts, { door: null, timer: 0, timerTotal: 0, distance: 0, waitCd: 0, delivered: 0, missed: 0 });
}

function houseDoor(building) {
  const offset = GIFT_DOOR_OFFSETS[building.face];
  if (!offset) return null;
  const tile = offset(building);
  return { x: tile.x * T, y: tile.y * T };
}

function giftHouseCandidates(fromX, fromY) {
  const doors = [];
  for (const building of bldgs) {
    if (building.style !== 'house') continue;
    const door = houseDoor(building);
    if (!door) continue;
    door.distance = Math.round(Math.hypot(door.x - fromX, door.y - fromY));
    if (door.distance >= XMAS_RULES.minDoorPx && door.distance <= XMAS_RULES.maxDoorPx) doors.push(door);
  }
  return doors;
}

function pickGiftHouse() {
  const doors = giftHouseCandidates(player.x, player.y);
  if (doors.length === 0) { gifts.waitCd = GIFT_RETRY_FRAMES; return; }
  const door = doors[Math.floor(jobRandom() * doors.length)];
  gifts.door = { x: door.x, y: door.y };
  gifts.distance = door.distance;
  gifts.timerTotal = gifts.timer = giftTimer(door.distance);
  gameEvents.emit('job:start', { job: XMAS_RULES.job, x: door.x, y: door.y, pay: XMAS_RULES.basePoints, timerTotal: gifts.timerTotal });
}

function failGift() {
  gameEvents.emit('job:fail', { job: XMAS_RULES.job, reason: 'late' });
  gifts.missed++;
  runState.jobsFailed++;
  gifts.door = null;
  pickGiftHouse();
}

function completeGift() {
  const points = giftPoints(gifts.timer, gifts.timerTotal);
  gameEvents.emit('job:complete', {
    job: XMAS_RULES.job, x: gifts.door.x, y: gifts.door.y, pay: XMAS_RULES.basePoints, tip: 0,
    timerLeft: gifts.timer, timerTotal: gifts.timerTotal, distance: gifts.distance,
  });
  runState.score += points;
  runState.jobsDone++;
  gifts.delivered++;
  scorePop(points, player.x, player.y);
  gifts.door = null;
  gifts.waitCd = XMAS_RULES.nextHouseDelayFrames;
}

function isGiftInReach() {
  if (!player.car || Math.abs(player.car.speed) >= XMAS_RULES.deliverSpeed) return false;
  return Math.hypot(player.x - gifts.door.x, player.y - gifts.door.y) < XMAS_RULES.deliverRadius;
}

function updateGiftRun() {
  endShiftOnVehicleLoss();
  if (gifts.waitCd > 0) {
    if (--gifts.waitCd === 0) pickGiftHouse();
    return;
  }
  if (!gifts.door) return;
  if (--gifts.timer <= 0) { failGift(); return; }
  if (isGiftInReach()) completeGift();
}

function drawGiftGlow(x, y) {
  const radius = GIFT_GLOW_RADIUS + Math.sin(frame * 0.1) * 6;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, 'rgba(255,190,90,0.75)');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

function drawGiftBox(x, y) {
  ctx.fillStyle = '#ffd23a'; ctx.fillRect(x - 7, y - 7, 14, 14);
  ctx.fillStyle = '#d6262e'; ctx.fillRect(x - 1.5, y - 7, 3, 14); ctx.fillRect(x - 7, y - 1.5, 14, 3);
}

function drawGiftGuide() {
  if (!gifts.door || !isXmasRun()) return;
  const x = gifts.door.x - camX, y = gifts.door.y - camY;
  drawGiftGlow(x, y);
  drawGiftBox(x, y - 14);
  drawGuide(gifts.door, GIFT_GUIDE_COLOR, t('xmas.hud.deliver'));
}
