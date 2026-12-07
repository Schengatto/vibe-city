const PLAYER_FALL_FRAMES = 36;

function playerIsFallen(pl) { return (pl.fallT | 0) > 0; }

function knockPlayerOffVehicle(pl, vehicle) {
  pl.fallT = PLAYER_FALL_FRAMES;
  pl.fallAngle = datan2(pl.y - vehicle.y, pl.x - vehicle.x);
  pl.moving = false; pl.walk = 0;
}

function updateFallenPlayer() {
  if (!playerIsFallen(player)) return false;
  player.fallT--;
  player.moving = false; player.walk = 0;
  mClicked = false;
  return true;
}
