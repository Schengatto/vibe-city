const isFreePoliceCar = car => !!car.wasPolice && (!car.driver || car.driver === 'net');
const needsPatrolCar = (playerCar, patrolRun) => !!patrolRun && !!playerCar && !playerCar.wasPolice;

function nearestPointTo(points, x, y) {
  let nearest = null, nearestDistance = Infinity;
  for (const point of points) {
    const distance = Math.hypot(point.x - x, point.y - y);
    if (distance < nearestDistance) { nearest = point; nearestDistance = distance; }
  }
  return nearest;
}

function patrolCarGuideTarget(carList, landmarkList, x, y) {
  const policeCar = nearestPointTo(carList.filter(isFreePoliceCar), x, y);
  if (policeCar) return policeCar;
  const stationDoors = landmarkList.filter(landmark => landmark.type === 'police').map(landmark => landmark.door);
  return nearestPointTo(stationDoors, x, y);
}

if (typeof module !== 'undefined') module.exports = { isFreePoliceCar, needsPatrolCar, patrolCarGuideTarget };
