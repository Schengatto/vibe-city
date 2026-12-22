'use strict';

const { loadPureScript } = require('../pure-scripts');
const { shiftCity } = require('../shift-city');

const { FREIGHT_CLASSES, freightShiftLevel, freightLevelSensitivity } = loadPureScript('missions/freight-cargo.js', [
  'FREIGHT_CLASSES', 'freightShiftLevel', 'freightLevelSensitivity',
]);
const { VEHICLE_PROFILES } = loadPureScript('world/vehicle-profiles.js', ['VEHICLE_PROFILES']);

const LORRY_MAX_TRAVEL_PX_PER_FRAME = Math.ceil(Math.max(...[VEHICLE_PROFILES.lorry.top].flat()));
const ARRIVAL_RADII_PX = 180;
const TRAVEL_ROUNDING_SLACK_PX = 2;
const INTEGRITY_ROUNDING = 0.5;
const INTEGRITY_EPSILON = 1e-6;

const isPlainStart = start => start.bayX === undefined;
const isPlainCompletion = completion => completion.cargo === undefined;

function integrityLimit(haul, damageAmounts, deliveries) {
  const { healthFactor } = FREIGHT_CLASSES[haul.cargo];
  const sensitivity = freightLevelSensitivity(freightShiftLevel(deliveries));
  const lost = damageAmounts.reduce((sum, amount) => sum + Math.max(0, amount - INTEGRITY_ROUNDING) * healthFactor * sensitivity, 0);
  return 100 - lost + INTEGRITY_ROUNDING;
}

function travelFailure(from, to) {
  if (!from) return null;
  const reachablePx = LORRY_MAX_TRAVEL_PX_PER_FRAME * (to.frame - from.frame) + ARRIVAL_RADII_PX + TRAVEL_ROUNDING_SLACK_PX;
  return Math.hypot(to.x - from.x, to.y - from.y) > reachablePx ? 'travel' : null;
}

function startFailure(city, start, deliveries, previousPoint) {
  if (isPlainStart(start)) return 'events';
  if (!city.isWarehouseDoor(start.bayX, start.bayY)) return 'bay';
  const haul = city.haulFor(start.bayX, start.bayY, deliveries);
  if (!haul) return 'destination';
  if (start.cargo !== haul.cargo || (start.urgent === 1) !== haul.urgent) return 'order';
  if (start.x !== Math.round(haul.x) || start.y !== Math.round(haul.y)) return 'destination';
  if (start.pay !== haul.gross) return 'formula';
  return travelFailure(previousPoint, { x: start.bayX, y: start.bayY, frame: start.frame });
}

const pacingFailure = (start, previousCompletionFrame, nextOrderFrames) =>
  previousCompletionFrame !== null && start.frame - previousCompletionFrame < nextOrderFrames ? 'pacing' : null;

function completionFailure(completion, openHaul, deliveries) {
  if (isPlainCompletion(completion)) return 'events';
  if (!openHaul) return 'sequence';
  const { start, haul, damages } = openHaul;
  if (completion.x !== start.x || completion.y !== start.y) return 'destination';
  if (completion.distance !== Math.round(haul.distance)) return 'distance';
  if (completion.pay !== haul.gross) return 'formula';
  const travel = travelFailure({ x: start.bayX, y: start.bayY, frame: start.frame }, completion);
  if (travel) return travel;
  const damageAmounts = damages.filter(damage => damage.frame < completion.frame).map(damage => damage.amount);
  return completion.integrity > integrityLimit(haul, damageAmounts, deliveries) + INTEGRITY_EPSILON ? 'integrity' : null;
}

function truckerLogFailure(events, city = shiftCity()) {
  if (!city) return null;
  let deliveries = 0, openHaul = null, previousPoint = null, previousCompletionFrame = null;
  for (const event of events) {
    if (event.type === 'js') {
      const reason = startFailure(city, event, deliveries, previousPoint) ?? pacingFailure(event, previousCompletionFrame, city.nextOrderFrames);
      if (reason) return reason;
      openHaul = { start: event, haul: city.haulFor(event.bayX, event.bayY, deliveries), damages: [] };
      previousPoint = { x: event.bayX, y: event.bayY, frame: event.frame };
    } else if (event.type === 'vd' && openHaul && event.frame > openHaul.start.frame) {
      openHaul.damages.push({ frame: event.frame, amount: event.amount });
    } else if (event.type === 'jf') {
      openHaul = null;
    } else if (event.type === 'jc') {
      const reason = completionFailure(event, openHaul, deliveries);
      if (reason) return reason;
      previousPoint = { x: event.x, y: event.y, frame: event.frame };
      previousCompletionFrame = event.frame;
      openHaul = null;
      deliveries++;
    }
  }
  return null;
}

module.exports = { truckerLogFailure, LORRY_MAX_TRAVEL_PX_PER_FRAME };
