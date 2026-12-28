const STORY_NUMBER_RING_RADIUS = 19;
const STORY_NUMBER_BADGE_RADIUS = 11;
const STORY_NUMBER_BADGE_RISE = 48;
const STORY_NUMBER_BADGE_COLOR = '#241608';
const STORY_NUMBER_TEXT_COLOR = '#fff';
const STORY_SIREN_PHASE_PER_FRAME = 0.2;

function drawStoryNumberBadge(x, y, number, color) {
  ctx.fillStyle = STORY_NUMBER_BADGE_COLOR; ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, STORY_NUMBER_BADGE_RADIUS, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = STORY_NUMBER_TEXT_COLOR;
  ctx.font = 'bold 15px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(number), x, y + 1);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

function drawStoryNumberMarker(placeKey, number, color) {
  const place = storyPlace(placeKey);
  const x = place.x - camX, y = place.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  drawStoryPulseRing(x, y, color, STORY_NUMBER_RING_RADIUS);
  drawStoryNumberBadge(x, y - STORY_NUMBER_BADGE_RISE, number, color);
}

function drawStoryGuests(step, { stepState }) {
  step.guests.forEach((guest, index) => {
    const status = stepState.guests[guest.id];
    if (status === 'waiting') drawStoryNumberMarker(guest.pickup, index + 1, STORY_TRIGGER_COLORS.person);
    if (status === 'riding') drawStoryNumberMarker(guest.stop, index + 1, STORY_GUIDE_COLOR);
  });
}

function drawStoryGarages(step, { stepState }) {
  step.places.forEach((placeKey, index) => {
    if (!stepState.emptied.includes(placeKey)) drawStoryNumberMarker(placeKey, index + 1, STORY_GUIDE_COLOR);
  });
}

function drawStoryRoadblockLight(car) {
  if (!car || storyVehicleIsLost(car)) return;
  const x = car.x - camX, y = car.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(car.angle);
  drawCarSiren({ role: 'police', lightPhase: frame * STORY_SIREN_PHASE_PER_FRAME }, car.h / 2);
  ctx.restore();
}

function drawStoryRoadblockLights(step, { roadblocks }) {
  step.roadblocks.forEach(key => roadblocks[key].forEach(drawStoryRoadblockLight));
}

registerStoryOverlay('passengers', drawStoryGuests);
registerStoryOverlay('rob', drawStoryGarages);
registerStoryOverlay('roadblocks', drawStoryRoadblockLights);
