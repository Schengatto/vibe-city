const VEHICLE_PROFILE_FIELDS = ['mass', 'accel', 'top', 'maxSpeed', 'gears'];
const VEHICLE_PROFILES = {
  saloon:    { mass: [0.85, 1.45], accel: [0.19, 0.11], top: [7.7, 5.6], maxSpeed: [3.4, 2.4], gears: 4 },
  taxi:      { mass: [1.1, 1.25], accel: [0.17, 0.15], top: [8.0, 7.7], maxSpeed: [3.6, 3.0], gears: 5 },
  moto:      { mass: [0.5, 0.6], accel: [0.19, 0.16], top: [8.7, 7.9], maxSpeed: [4.0, 3.0], gears: 5 },
  spider:    { mass: 0.8, accel: 0.22, top: 10.1, maxSpeed: 4.0, gears: 5 },
  sleigh:    { mass: 0.9, accel: 0.2, top: 9.4, maxSpeed: 4.0, gears: 5 },
  bus:       { mass: 7.0, accel: 0.045, top: 5.7, maxSpeed: 2.2, gears: 5 },
  lorry:     { mass: 6.0, accel: 0.055, top: 6.1, maxSpeed: 2.4, gears: 5 },
  police:    { mass: 1.3, accel: 0.17, top: 8.0, maxSpeed: 5.1, gears: 5 },
  ambulance: { mass: 2.2, accel: 0.13, top: 7.5 },
  fire:      { mass: 5.5, accel: 0.065, top: 5.7, gears: 3 },
  armored:   { mass: 5.0, accel: 0.075, top: 6.0, gears: 3 },
  market:    { mass: 2.2, accel: 0.09, top: 6.2, gears: 3 },
  gunshop:   { mass: 2.0, accel: 0.10, top: 6.5 },
  tank:      { mass: 12.0, accel: 0.045, top: 4.1, gears: 2 },
  armyjeep:  { mass: 2.2, accel: 0.11, top: 7.1, maxSpeed: 4.8, gears: 4 },
};
const FASTEST_VEHICLE_TOP = Math.max(...Object.values(VEHICLE_PROFILES).flatMap(profile => [profile.top].flat()));
const CAR_STEER_RATE = 0.06, BIKE_STEER_RATE = 0.075, TANK_STEER_RATE = 0.045;
const STEER_REFERENCE_MASS = 1.15;
const MIN_STEER_FACTOR = 0.5, MAX_STEER_FACTOR = 1.1;
const SHIFT_MASS_CAP = 4.5;

function vehicleProfileValue(range, heaviness) {
  return Array.isArray(range) ? range[0] + (range[1] - range[0]) * heaviness : range;
}
function applyVehicleProfile(car, kind) {
  const profile = VEHICLE_PROFILES[kind], heaviness = random();
  for (const field of VEHICLE_PROFILE_FIELDS) {
    if (field in profile) car[field] = vehicleProfileValue(profile[field], heaviness);
  }
  return car;
}
function vehicleSteerRate(car) {
  if (car.isBike) return BIKE_STEER_RATE;
  if (car.isTank) return TANK_STEER_RATE;
  const massRatio = STEER_REFERENCE_MASS / (car.mass || 1), fourthRoot = Math.sqrt(Math.sqrt(massRatio));
  const massFactor = fourthRoot * Math.sqrt(fourthRoot);
  return CAR_STEER_RATE * Math.min(MAX_STEER_FACTOR, Math.max(MIN_STEER_FACTOR, massFactor));
}
function vehicleProfileKind(car) {
  if (car.isTank) return 'tank';
  if (car.isBike) return 'moto';
  if (car.isTaxi) return 'taxi';
  if (car.wasPolice) return 'police';
  return VEHICLE_PROFILES[car.livery] ? car.livery : 'saloon';
}
function nominalVehicleMass(car) {
  const mass = VEHICLE_PROFILES[vehicleProfileKind(car)].mass;
  return Array.isArray(mass) ? (mass[0] + mass[1]) / 2 : mass;
}
function gearShiftFrames(car) {
  return Math.round(7 + Math.min(car.mass || 1, SHIFT_MASS_CAP) * 4);
}
