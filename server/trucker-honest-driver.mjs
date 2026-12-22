export const HONEST_DRIVER_SOURCE = `
globalThis.honest = (() => {
  const LORRY_PX_PER_FRAME = 6.1;
  const WAIT_GUARD_FRAMES = 4000;
  const JOURNAL_TYPES = ['job:pickup', 'job:start', 'job:complete', 'job:fail'];
  const journal = [];
  const realCar = () => player.car;

  for (const type of JOURNAL_TYPES) gameEvents.on(type, payload => journal.push({ type, ...payload }));

  const advanceFrame = () => { matchElapsedFrames++; frame++; };
  const idle = frames => { for (let step = 0; step < frames; step++) { advanceFrame(); updateTrucker(); } };
  const hit = amounts => { for (const amount of amounts) damageCar(realCar(), amount, 0); };
  const placeLorryAt = point => { Object.assign(realCar(), { x: point.x, y: point.y, speed: 0 }); };

  function waitForOffer() {
    if (!truckerActive()) trucker.waitCd = Math.max(1, trucker.waitCd);
    for (let guard = 0; guard < WAIT_GUARD_FRAMES && !truckerActive(); guard++) idle(1);
    return truckerActive();
  }

  function driveTo(target, phaseBefore, closingDamages = []) {
    const car = realCar();
    for (let guard = 0; guard < WAIT_GUARD_FRAMES && trucker.phase === phaseBefore; guard++) {
      const gap = dist(car.x, car.y, target.x, target.y);
      const step = Math.min(LORRY_PX_PER_FRAME, gap);
      if (gap > 0) { car.x += (target.x - car.x) / gap * step; car.y += (target.y - car.y) / gap * step; }
      advanceFrame();
      if (dist(car.x, car.y, target.x, target.y) < FREIGHT_ARRIVAL_PX) hit(closingDamages);
      updateTrucker();
    }
  }

  function haul({ openingDamages = [], closingDamages = [], arriveLate = false, loseCargo = false } = {}) {
    if (!waitForOffer()) return false;
    driveTo(trucker.bay, 'load');
    if (trucker.phase !== 'haul') return false;
    hit(openingDamages);
    if (loseCargo) { truckerCargoImpact(realCar(), 40); idle(1); return true; }
    if (arriveLate) { while (trucker.timer > 0) idle(1); }
    driveTo(trucker.dest, 'haul', closingDamages);
    return true;
  }

  function dropOrderAndBoardAgain() {
    const lorry = realCar();
    waitForOffer();
    player.car = { isFreight: false, health: 100, x: lorry.x, y: lorry.y, speed: 0 };
    updateTrucker();
    player.car = lorry;
    trucker.waitCd = 1;
  }

  function begin(config) {
    cancelTrucker();
    journal.length = 0;
    matchElapsedFrames = 0;
    gameEvents.enabled = true;
    runConfig = config;
    startRun();
  }

  function finishAtFullTime() {
    while (matchElapsedFrames < runConfig.minutes * 3600) idle(1);
    return encodeShiftLog(runState, matchElapsedFrames - runState.startFrame, runConfig);
  }

  const warehouseDoors = () => {
    const byKey = new Map();
    for (const building of bldgs) {
      const door = building.style === 'warehouse' ? buildingDoor(building) : null;
      if (door) byKey.set(Math.round(door.x) + ',' + Math.round(door.y), { x: door.x, y: door.y });
    }
    return [...byKey.values()];
  };

  return { journal, begin, haul, idle, placeLorryAt, dropOrderAndBoardAgain, finishAtFullTime, warehouseDoors };
})();
`;
