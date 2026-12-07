'use strict';

const vm = require('node:vm');
const { bundleContext } = require('./race-cities');
const { loadPureScript } = require('./pure-scripts');

const { XMAS_RULES, giftHouseDoor } = loadPureScript('events/xmas-event.js', ['XMAS_RULES', 'giftHouseDoor']);

const HOUSE_SNAPSHOT = `({ tilePx: T, houses: bldgs.filter(building => building.style === 'house')
  .map(({ x0, y0, x1, y1, face }) => ({ x0, y0, x1, y1, face })) })`;

const log = (...parts) => console.log(new Date().toISOString(), '[xmas-city]', ...parts);

let houseDoors = null;

const doorKey = (x, y) => Math.round(x) + ',' + Math.round(y);

function buildHouseDoors(roomCode) {
  const { tilePx, houses } = vm.runInContext(HOUSE_SNAPSHOT, bundleContext(roomCode));
  const doors = houses.map(house => giftHouseDoor(house, tilePx)).filter(Boolean);
  return new Map(doors.map(door => [doorKey(door.x, door.y), { x: Math.round(door.x), y: Math.round(door.y) }]));
}

function xmasHouseDoors() {
  if (!houseDoors) houseDoors = buildHouseDoors(XMAS_RULES.roomCode);
  return houseDoors;
}

const isXmasHouseDoor = (x, y) => xmasHouseDoors().has(doorKey(x, y));

function warmXmasHouseDoors() {
  try {
    log(xmasHouseDoors().size, 'house doors ready');
  } catch (error) {
    log('build failed', error && error.message);
  }
}

module.exports = { xmasHouseDoors, isXmasHouseDoor, warmXmasHouseDoors };
