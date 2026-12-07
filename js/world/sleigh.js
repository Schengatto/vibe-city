const SLEIGH_WIDTH = 56;
const SLEIGH_HEIGHT = 24;
const SLEIGH_COLOR = '#b3202a';
const SLEIGH_HEALTH = 300;

function makeSleigh(point) {
  const sleigh = makeParked(point.x, point.y, point.angle);
  sleigh.parkedDecor = false;
  sleigh.isSleigh = true;
  sleigh.w = SLEIGH_WIDTH;
  sleigh.h = SLEIGH_HEIGHT;
  sleigh.colH = vehicleColH(false, SLEIGH_HEIGHT);
  sleigh.color = SLEIGH_COLOR;
  sleigh.health = SLEIGH_HEALTH;
  return applyVehicleProfile(sleigh, 'sleigh');
}
