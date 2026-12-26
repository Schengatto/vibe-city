const XMAS_RULES = Object.freeze({
  minutes: 5,
  job: 'gifts',
  roomCode: 'PXMAS',
  minDoorPx: 600,
  maxDoorPx: 1800,
  deliverRadius: 62,
  deliverSpeed: 0.8,
  timerPxPerFrame: 2.4,
  basePoints: 100,
  bonusPoints: 200,
  nextHouseDelayFrames: 45,
  boardLimit: 50,
  medals: Object.freeze({ bronze: 800, silver: 1600, gold: 2400 })
});

const XMAS_FIRST_DECEMBER_DAY = 24;
const XMAS_LAST_EVENT_DAY = 6;
const XMAS_LAST_VISIBLE_DAY = 30;

function giftHouseDoor(building, tilePx) {
  return buildingDoorAt(building, tilePx);
}

function xmasYearInWindow(nowMs, lastJanuaryDay) {
  const date = new Date(nowMs);
  const year = date.getUTCFullYear();
  if (date.getUTCMonth() === 11 && date.getUTCDate() >= XMAS_FIRST_DECEMBER_DAY) return year;
  if (date.getUTCMonth() === 0 && date.getUTCDate() <= lastJanuaryDay) return year - 1;
  return null;
}

function xmasEventYear(nowMs) {
  return xmasYearInWindow(nowMs, XMAS_LAST_EVENT_DAY);
}

function isXmasOpen(nowMs) {
  return xmasEventYear(nowMs) !== null;
}

function xmasBoardId(year) {
  return `xmas:${year}:v${BOARD_CITY_VERSION}`;
}

function xmasBoardYear(nowMs) {
  return xmasYearInWindow(nowMs, XMAS_LAST_VISIBLE_DAY);
}

function giftPoints(timerLeft, timerTotal) {
  if (!(timerTotal > 0)) return 0;
  const remaining = Math.min(1, Math.max(0, timerLeft / timerTotal));
  return Math.round(XMAS_RULES.basePoints + XMAS_RULES.bonusPoints * remaining);
}

function giftTimer(distance) {
  return Math.round(distance / XMAS_RULES.timerPxPerFrame);
}

function xmasMedal(score) {
  const { gold, silver, bronze } = XMAS_RULES.medals;
  if (score >= gold) return 'gold';
  if (score >= silver) return 'silver';
  if (score >= bronze) return 'bronze';
  return null;
}

if (typeof module !== 'undefined') module.exports = {
  XMAS_RULES, xmasEventYear, isXmasOpen, xmasBoardId, xmasBoardYear, giftPoints, giftTimer, xmasMedal, giftHouseDoor
};
