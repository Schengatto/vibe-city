export const RAM_DRIVER = `
  var RAM_RUN_UP = 90, RAM_BACK_OFF = 160, RAM_SPEED = 6, RAM_TICKS = 40;
  function parkTestPlayerBehind(target, distance, speed) {
    const x = target.x - dcos(target.angle) * distance, y = target.y - dsin(target.angle) * distance;
    Object.assign(player.car, { x, y, angle: target.angle, speed, kvx: 0, kvy: 0, kox: 0, koy: 0, koa: 0 });
    player.x = x; player.y = y;
  }
  function ramCar(target) {
    const healthBefore = target.health;
    parkTestPlayerBehind(target, RAM_RUN_UP, RAM_SPEED);
    for (let tick = 0; tick < RAM_TICKS && target.health === healthBefore; tick++) update();
    if (player.car) parkTestPlayerBehind(target, RAM_BACK_OFF, 0);
    return healthBefore - target.health;
  }
`;
