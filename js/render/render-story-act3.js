const STORY_GUEST_RING_RADIUS = 19;
const STORY_GUEST_BADGE_RADIUS = 11;
const STORY_GUEST_BADGE_RISE = 30;
const STORY_GUEST_BADGE_COLOR = '#241608';
const STORY_GUEST_NUMBER_COLOR = '#fff';

function drawStoryGuestBadge(x, y, number, color) {
  ctx.fillStyle = STORY_GUEST_BADGE_COLOR; ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, STORY_GUEST_BADGE_RADIUS, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = STORY_GUEST_NUMBER_COLOR;
  ctx.font = 'bold 15px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(number), x, y + 1);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

function drawStoryGuestMarker(placeKey, number, color) {
  const place = storyPlace(placeKey);
  const x = place.x - camX, y = place.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  drawStoryPulseRing(x, y, color, STORY_GUEST_RING_RADIUS);
  drawStoryGuestBadge(x, y - STORY_GUEST_BADGE_RISE, number, color);
}

function drawStoryGuests(step, { stepState }) {
  step.guests.forEach((guest, index) => {
    const status = stepState.guests[guest.id];
    if (status === 'waiting') drawStoryGuestMarker(guest.pickup, index + 1, STORY_TRIGGER_COLORS.person);
    if (status === 'riding') drawStoryGuestMarker(guest.stop, index + 1, STORY_GUIDE_COLOR);
  });
}

registerStoryDrawing('passengers', drawStoryGuests);
