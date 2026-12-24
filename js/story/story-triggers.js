const STORY_PHONE_RING_RADIUS = 500;
const STORY_PHONE_TRIGGER_RADIUS = 24;
const STORY_FOOT_TRIGGER_RADIUS = { phone: STORY_PHONE_TRIGGER_RADIUS, person: 32 };
const STORY_OFFER_AGAIN_RADIUS = 120;
const STORY_CAR_OFFER_TICKS = 300;

let storyOffer = null;
let storyBlockedSpot = null;
let storyRingStopper = null;
let storyRingSpotId = 0;

function storyMuteRing() {
  if (!storyRingStopper) return;
  storyRingStopper();
  storyRingStopper = null;
}

function storyStopRing() {
  storyRingSpotId = 0;
  storyMuteRing();
}

function storyReleaseOfferHold() {
  if (!storyOffer || storyOffer.savedMissionsOn === null) return;
  missionsOn = storyOffer.savedMissionsOn;
  storyOffer.savedMissionsOn = null;
}

function storyCloseOffer() {
  storyReleaseOfferHold();
  storyOffer = null;
  if (typeof closeStoryPanel === 'function') closeStoryPanel();
}

function storyResetTriggers() {
  storyCloseOffer();
  storyBlockedSpot = null;
  storyStopRing();
  storyRemoveAllTriggerEntities();
}

function storyTriggerReady() {
  if (!isStoryAvailable() || isStoryBusy() || downT > 0 || playerIsFallen(player)) return false;
  if (typeof phoneFetch !== 'undefined' && phoneFetch) return false;
  return !(typeof phoneRing !== 'undefined' && (phoneRing.phase === 'call' || phoneRing.phase === 'busy'));
}

function openStoryOffer(def) {
  storyOffer = { def, car: null, acceptFrame: 0, savedMissionsOn: null };
  storyStopRing();
  if (typeof showStoryOffer === 'function') showStoryOffer(def, acceptStoryOffer, declineStoryOffer, true);
}

function openStoryCarOffer(def, car) {
  storyOffer = { def, car, acceptFrame: matchElapsedFrames + STORY_CAR_OFFER_TICKS, savedMissionsOn: missionsOn };
  cancelFreePlayJobs();
  missionsOn = false;
  storyStopRing();
  if (typeof showStoryOffer === 'function') showStoryOffer(def, acceptStoryOffer, declineStoryOffer, false);
}

function acceptStoryOffer() {
  const offer = storyOffer;
  if (!offer) return;
  if (offer.car) storyReleaseTriggerEntity(offer.def.id);
  storyResetTriggers();
  startStoryMission(offer.def, offer.car);
}

function storyBlockSpotOf(def) {
  const place = storyPlace(def.trigger.place);
  storyBlockedSpot = { id: def.id, x: place.x, y: place.y };
}

function declineStoryOffer() {
  const offer = storyOffer;
  if (!offer) return;
  storyCloseOffer();
  if (offer.car) storyLoseTriggerEntity(offer.def.id); else storyBlockSpotOf(offer.def);
}

function storyNearestSpot(radiusOf) {
  let nearest = null, nearestDistance = Infinity;
  for (const spot of storyTriggerSpots()) {
    const radius = radiusOf(spot);
    const distance = dist(player.x, player.y, spot.x, spot.y);
    if (!radius || distance >= radius || distance >= nearestDistance) continue;
    nearest = spot; nearestDistance = distance;
  }
  return nearest;
}

function storyNearestPhoneSpot(radius) {
  return storyNearestSpot(spot => (spot.type === 'phone' ? radius : 0));
}

function storyFootTriggerRadius(spot) {
  if (spot.type === 'person' && !storyHasTriggerEntity(spot.id)) return 0;
  return STORY_FOOT_TRIGGER_RADIUS[spot.type] || 0;
}

function storyOfferPersonGone({ def }) {
  return def.trigger.type === 'person' && !storyHasTriggerEntity(def.id);
}

function storyStarsStopCarOffer() {
  return !!storyOffer.car && player.car === storyOffer.car && wanted > 0;
}

function storyOfferShouldClose() {
  if (downT > 0 || playerIsFallen(player)) return true;
  if (storyOffer.car) return player.car !== storyOffer.car || wanted > 0;
  if (player.car || storyOfferPersonGone(storyOffer)) return true;
  const place = storyPlace(storyOffer.def.trigger.place);
  return dist(player.x, player.y, place.x, place.y) > STORY_OFFER_AGAIN_RADIUS;
}

function storyCloseStaleOffer() {
  if (!storyOffer || !storyOfferShouldClose()) return;
  const stoppedByStars = storyStarsStopCarOffer();
  declineStoryOffer();
  if (stoppedByStars) toast(t('story.wantedFirst'));
}

function storyReleaseBlock() {
  if (!storyBlockedSpot) return;
  if (dist(player.x, player.y, storyBlockedSpot.x, storyBlockedSpot.y) > STORY_OFFER_AGAIN_RADIUS) storyBlockedSpot = null;
}

function storyDailyRingIsRinging() {
  return typeof phoneRing !== 'undefined' && phoneRing.phase === 'ringing';
}

function tickStoryRing() {
  const spot = isStoryBusy() ? null : storyNearestPhoneSpot(STORY_PHONE_RING_RADIUS);
  if (!spot) { storyStopRing(); return; }
  storyRingSpotId = spot.id;
  if (storyDailyRingIsRinging()) { storyMuteRing(); return; }
  if (!storyRingStopper) storyRingStopper = playPhoneRing();
}

function storyDefById(id) {
  return storyCatalogue().missions.find(mission => mission.id === id);
}

function tickStoryOffering() {
  if (!storyTriggerReady() || player.car) return;
  const spot = storyNearestSpot(storyFootTriggerRadius);
  if (!spot || (storyBlockedSpot && storyBlockedSpot.id === spot.id)) return;
  if (wanted <= 0) { openStoryOffer(storyDefById(spot.id)); return; }
  storyBlockedSpot = spot;
  toast(t('story.wantedFirst'));
}

function tickStoryCarOffer() {
  if (storyOffer && storyOffer.car && matchElapsedFrames >= storyOffer.acceptFrame) acceptStoryOffer();
}

function tickStoryTriggers() {
  if (!isStoryAvailable()) { storyResetTriggers(); return; }
  tickStoryTriggerEntities();
  storyCloseStaleOffer();
  tickStoryCarOffer();
  storyReleaseBlock();
  tickStoryOffering();
  storyCheckTriggerCar();
  tickStoryRing();
}
