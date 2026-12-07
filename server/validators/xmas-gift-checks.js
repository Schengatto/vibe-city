'use strict';

const { loadPureScript } = require('../pure-scripts');
const { isXmasHouseDoor } = require('../xmas-city');
const { FRAME_SLACK } = require('./shift');

const { XMAS_RULES } = loadPureScript('events/xmas-event.js', ['XMAS_RULES']);
const { VEHICLE_PROFILES } = loadPureScript('world/vehicle-profiles.js', ['VEHICLE_PROFILES']);

const SLEIGH_SPEED_TOLERANCE = 1.05;
const SLEIGH_TRAVEL_PX_PER_FRAME = VEHICLE_PROFILES.sleigh.top * SLEIGH_SPEED_TOLERANCE;
const POSITION_EPSILON_PX = 1;
const DELIVER_REACH_PX = XMAS_RULES.deliverRadius + POSITION_EPSILON_PX;
const MAX_GIFTS_PER_RUN = 90;

const gapBetween = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);

function startFailure(start, walk) {
  if (!isXmasHouseDoor(start.x, start.y)) return 'door';
  if (walk.lastDelivery && start.frame - walk.lastDelivery.frame < XMAS_RULES.nextHouseDelayFrames) return 'pace';
  walk.openHouse = start;
  return null;
}

function legDistanceFailure(house, completion, lastDelivery) {
  if (!lastDelivery) return null;
  const doorToDoor = gapBetween(lastDelivery, house);
  const slack = (house.frame - lastDelivery.frame) * SLEIGH_TRAVEL_PX_PER_FRAME + DELIVER_REACH_PX;
  return Math.abs(completion.distance - doorToDoor) > slack ? 'distance' : null;
}

function completionFailure(completion, walk) {
  const house = walk.openHouse;
  if (!house) return 'sequence';
  if (gapBetween(house, completion) > DELIVER_REACH_PX) return 'position';
  const minimumTravelPx = completion.distance - XMAS_RULES.deliverRadius;
  if ((completion.frame - house.frame) * SLEIGH_TRAVEL_PX_PER_FRAME < minimumTravelPx) return 'travel';
  const legReason = legDistanceFailure(house, completion, walk.lastDelivery);
  if (legReason) return legReason;
  if (++walk.deliveries > MAX_GIFTS_PER_RUN) return 'too_many';
  walk.lastDelivery = { x: house.x, y: house.y, frame: completion.frame };
  walk.openHouse = null;
  return null;
}

function failureEnd(failure, walk) {
  const house = walk.openHouse;
  if (!house) return 'sequence';
  if (failure.frame - house.frame < house.timerTotal - FRAME_SLACK) return 'timeout';
  walk.openHouse = null;
  walk.lastDelivery = null;
  return null;
}

const GIFT_STEPS = { js: startFailure, jc: completionFailure, jf: failureEnd };

function giftLogFailure(events) {
  const walk = { openHouse: null, lastDelivery: null, deliveries: 0 };
  for (const event of events) {
    const step = GIFT_STEPS[event.type];
    const reason = step ? step(event, walk) : null;
    if (reason) return reason;
  }
  return null;
}

module.exports = { giftLogFailure, MAX_GIFTS_PER_RUN, SLEIGH_TRAVEL_PX_PER_FRAME, DELIVER_REACH_PX };
