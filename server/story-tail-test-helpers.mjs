export const TAIL_SANDBOX_HELPERS = `
  function repeatTailStep(state, distance, ticks) {
    for (let index = 0; index < ticks; index++) state = storyTailStep(state, distance);
    return state;
  }
  function storyCarNow() { return storyVehicle('accountantCar'); }
  function standNearCar(offsetX, offsetY) {
    const car = storyCarNow();
    player.x = car.x + offsetX; player.y = car.y + offsetY; player.health = 100;
  }
  function moveCarToOtherEdge(car) {
    const offsets = [[500, 0], [-500, 0], [0, 500], [0, -500], [700, 700]];
    const spot = offsets.map(([dx, dy]) => nearestRoadSpot(car.x + dx, car.y + dy)).find(found => found.edgeIndex !== car.edge);
    car.edge = spot.edgeIndex; car.t = spot.t; car.ed = 1; car.junctionTurn = null; car.speed = 0;
    railPlace(car);
  }
  function ticksUntilArrival(maxTicks, moveAt) {
    for (let index = 0; index < maxTicks; index++) {
      if (!storyMission || storyMission.stepIndex >= 2) return index;
      if (index === moveAt) moveCarToOtherEdge(storyCarNow());
      standNearCar(300, 0);
      update();
    }
    return -1;
  }
  function biggestJump(ticks) {
    let before = { x: storyCarNow().x, y: storyCarNow().y }, biggest = 0;
    for (let index = 0; index < ticks; index++) {
      standNearCar(300, 0);
      update();
      const car = storyCarNow();
      biggest = Math.max(biggest, dist(before.x, before.y, car.x, car.y));
      before = { x: car.x, y: car.y };
    }
    return biggest;
  }
`;
