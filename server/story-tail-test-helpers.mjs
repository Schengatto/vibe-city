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
  function trafficCarBeforeNode(edgeIndex, nodeIndex, distance, maxSpeed) {
    const edge = edges[edgeIndex], direction = edge.b === nodeIndex ? 1 : -1, share = distance / edge.len;
    const car = makeTrafficCar(edgeIndex, direction, direction > 0 ? 1 - share : share);
    car.maxSpeed = maxSpeed; car.speed = 0;
    cars.push(car);
    return car;
  }
  function lockJunctionAhead(car, queueLength) {
    const { ni: nodeIndex } = carTargetNode(car);
    for (let place = 0; place < queueLength; place++) trafficCarBeforeNode(car.edge, nodeIndex, 90 + place * 75, 2.6);
    nodes[nodeIndex].edges.filter(edgeIndex => edgeIndex !== car.edge).forEach(edgeIndex => trafficCarBeforeNode(edgeIndex, nodeIndex, 80, 0));
    return { signal: !!nodes[nodeIndex].signal };
  }
  function meetTurningCarAtJunction(w, h, mass) {
    for (let index = 0; index < 600; index++) {
      standNearCar(300, 0);
      update();
      const car = storyCarNow(), { ni: nodeIndex, d: carDistance } = carTargetNode(car);
      const turns = car.junctionTurn && car.junctionTurn.alignment < 0.5;
      const otherRoads = nodes[nodeIndex].edges.filter(edgeIndex => edgeIndex !== car.edge);
      if (!turns || carDistance > 25 || nodes[nodeIndex].signal || otherRoads.length < 3) continue;
      cars.splice(0, cars.length, car);
      const other = Object.assign(trafficCarBeforeNode(otherRoads[2], nodeIndex, 30, 2.6), { w, h, mass });
      other.junctionTurn = planJunctionTurn(other, () => car.junctionTurn.exit);
      other.kox = 12.17; other.koy = -7.1;
      railPlace(other);
      return true;
    }
    return false;
  }
  function queueAtLight(isRed) {
    const car = storyCarNow(), nodeIndex = nodes.findIndex(node => node.signal && node.edges.some(edgeIndex => edges[edgeIndex].len > 350));
    const edgeIndex = nodes[nodeIndex].edges.find(index => edges[index].len > 350), edge = edges[edgeIndex];
    const first = trafficCarBeforeNode(edgeIndex, nodeIndex, 80, 0);
    cars.splice(0, cars.length, car, first);
    car.edge = edgeIndex; car.ed = first.ed; car.t = first.t - first.ed * 50 / edge.len; car.junctionTurn = null; car.speed = 0;
    railPlace(car);
    const alongX = Math.abs(car.dir.x) >= Math.abs(car.dir.y), lights = { greenH, greenV };
    greenH = alongX !== isRed; greenV = !greenH;
    for (let index = 0; index < 200; index++) storyFollowSpeedCap(car, edge);
    ({ greenH, greenV } = lights);
    return { jammedTicks: car.storyDrive.jammedTicks, waved: first.junctionPriorityUntil > frame };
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
