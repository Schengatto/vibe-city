function stepOutBesideCar(pl, c) {
  const nx = dcos(c.angle + Math.PI / 2), ny = dsin(c.angle + Math.PI / 2);
  let ex = c.x + nx * 34, ey = c.y + ny * 34;
  if (boxHits(ex, ey, pl.r, pl.r)) { ex = c.x - nx * 34; ey = c.y - ny * 34; }
  if (boxHits(ex, ey, pl.r, pl.r)) { ex = c.x; ey = c.y; }
  pl.x = ex; pl.y = ey;
  pl.car = null;
  resetReportedPositionGate(pl);
}

function rivalDriverOf(car, thief) {
  if (car.driver !== 'player' || car.owner === thief.id) return null;
  return playerById(car.owner);
}

function ejectRivalDriver(car, thief) {
  const victim = rivalDriverOf(car, thief);
  if (!victim) return;
  stepOutBesideCar(victim, car);
  knockPlayerOffVehicle(victim, car);
  pushEvent(victim, 'pvp.carStolen', { name: thief.name });
  pushEvent(thief, 'pvp.stoleCar', { name: victim.name });
}
