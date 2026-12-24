const STORY_PHONE_RING_RADIUS = 500;
const STORY_PHONE_TRIGGER_RADIUS = 24;
const STORY_OFFER_AGAIN_RADIUS = 120;

let storyOffer = null;
let storyBlockedSpot = null;
let storyRingStopper = null;
let storyRingSpotId = 0;

function storyStopRing() {
  storyRingSpotId = 0;
  if (!storyRingStopper) return;
  storyRingStopper();
  storyRingStopper = null;
}

function storyCloseOffer() {
  storyOffer = null;
  if (typeof closeStoryPanel === 'function') closeStoryPanel();
}

function storyResetTriggers() {
  storyCloseOffer();
  storyBlockedSpot = null;
  storyStopRing();
}

function storyTriggerReady() {
  if (!isStoryAvailable() || isStoryBusy() || downT > 0 || playerIsFallen(player)) return false;
  if (typeof phoneFetch !== 'undefined' && phoneFetch) return false;
  return !(typeof phoneRing !== 'undefined' && (phoneRing.phase === 'call' || phoneRing.phase === 'busy'));
}

function openStoryOffer(def) {
  storyOffer = { def, car: null, acceptFrame: 0, savedMissionsOn: null };
  storyStopRing();
  if (typeof showStoryOffer === 'function') showStoryOffer(def, acceptStoryOffer, declineStoryOffer);
}

function acceptStoryOffer() {
  const offer = storyOffer;
  if (!offer) return;
  storyResetTriggers();
  startStoryMission(offer.def, offer.car);
}

function declineStoryOffer() {
  if (!storyOffer) return;
  const place = storyPlace(storyOffer.def.trigger.place);
  storyBlockedSpot = { id: storyOffer.def.id, x: place.x, y: place.y };
  storyCloseOffer();
}

function storyNearestPhoneSpot(radius) {
  let nearest = null, nearestDistance = radius;
  for (const spot of storyTriggerSpots()) {
    if (spot.type !== 'phone') continue;
    const distance = dist(player.x, player.y, spot.x, spot.y);
    if (distance >= nearestDistance) continue;
    nearest = spot; nearestDistance = distance;
  }
  return nearest;
}

function storyOfferShouldClose() {
  if (downT > 0 || playerIsFallen(player)) return true;
  const place = storyPlace(storyOffer.def.trigger.place);
  return dist(player.x, player.y, place.x, place.y) > STORY_OFFER_AGAIN_RADIUS;
}

function storyReleaseBlock() {
  if (!storyBlockedSpot) return;
  if (dist(player.x, player.y, storyBlockedSpot.x, storyBlockedSpot.y) > STORY_OFFER_AGAIN_RADIUS) storyBlockedSpot = null;
}

function tickStoryRing() {
  const spot = isStoryBusy() ? null : storyNearestPhoneSpot(STORY_PHONE_RING_RADIUS);
  if (!spot) { storyStopRing(); return; }
  storyRingSpotId = spot.id;
  if (!storyRingStopper) storyRingStopper = playPhoneRing();
}

function storyDefById(id) {
  return storyCatalogue().missions.find(mission => mission.id === id);
}

function tickStoryOffering() {
  if (!storyTriggerReady() || player.car) return;
  const spot = storyNearestPhoneSpot(STORY_PHONE_TRIGGER_RADIUS);
  if (!spot || (storyBlockedSpot && storyBlockedSpot.id === spot.id)) return;
  if (wanted <= 0) { openStoryOffer(storyDefById(spot.id)); return; }
  storyBlockedSpot = spot;
  toast(t('story.wantedFirst'));
}

function tickStoryTriggers() {
  if (!isStoryAvailable()) { storyResetTriggers(); return; }
  if (storyOffer && storyOfferShouldClose()) declineStoryOffer();
  storyReleaseBlock();
  tickStoryOffering();
  tickStoryRing();
}
