const VEHICLE_PROFILE_FIELDS = ['mass', 'accel', 'top', 'maxSpeed', 'gears'];
const VEHICLE_PROFILES = {
  saloon:    { mass: [0.85, 1.45], accel: [0.19, 0.11], top: [7.7, 5.6], maxSpeed: [3.4, 2.4], gears: 4 },
  taxi:      { mass: [1.1, 1.25], accel: [0.17, 0.15], top: [8.0, 7.7], maxSpeed: [3.6, 3.0], gears: 5 },
  moto:      { mass: [0.5, 0.6], accel: [0.19, 0.16], top: [8.7, 7.9], maxSpeed: [4.0, 3.0], gears: 5 },
  spider:    { mass: 0.8, accel: 0.22, top: 10.1, maxSpeed: 4.0, gears: 5 },
  sleigh:    { mass: 0.9, accel: 0.2, top: 9.4, maxSpeed: 4.0, gears: 5 },
  bus:       { mass: 3.6, accel: 0.045, top: 5.7, maxSpeed: 2.2, gears: 5 },
  lorry:     { mass: 3.0, accel: 0.055, top: 6.1, maxSpeed: 2.4, gears: 5 },
  police:    { mass: 1.3, accel: 0.17, top: 8.0, maxSpeed: 5.1, gears: 5 },
  ambulance: { mass: 1.5, accel: 0.13, top: 7.5 },
  fire:      { mass: 2.8, accel: 0.065, top: 5.7, gears: 3 },
  armored:   { mass: 2.6, accel: 0.075, top: 6.0, gears: 3 },
  market:    { mass: 1.8, accel: 0.09, top: 6.2, gears: 3 },
  gunshop:   { mass: 1.6, accel: 0.10, top: 6.5 },
  tank:      { mass: 4.5, accel: 0.045, top: 4.1, gears: 2 },
  armyjeep:  { mass: 1.9, accel: 0.11, top: 7.1, maxSpeed: 4.8, gears: 4 },
};
const FASTEST_VEHICLE_TOP = Math.max(...Object.values(VEHICLE_PROFILES).flatMap(profile => [profile.top].flat()));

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
