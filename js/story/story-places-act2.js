const STORY_PLACES_ACT2 = {
  qiu: { x: 6992, y: 9456 },
  qiuTourOne: { x: 6384, y: 10384 },
  qiuTourTwo: { x: 8496, y: 10256 },
  qiuTourThree: { x: 6800, y: 11632 },
  marketVan: { x: 6739, y: 12446, angle: 0 },
  fireworksDrop: { x: 3984, y: 22448 },
  qiuDragon: { x: 7408, y: 10896 },
  qiuCarDefend: { x: 7610, y: 11027, angle: 0 },
  phoneBlackMarket: { x: 7952, y: 8592 },
  crateOne: { x: 5776, y: 9008 },
  crateTwo: { x: 8656, y: 9296 },
  crateThree: { x: 6000, y: 11056 },
  crateFour: { x: 8624, y: 11984 },
  phoneCollector: { x: 6544, y: 10256 },
  shopOne: { x: 6000, y: 8624 },
  shopTwo: { x: 8656, y: 9808 },
  shopThree: { x: 7024, y: 11632 },
  shopFour: { x: 6992, y: 14576 },
  shopFiveFerro: { x: 8208, y: 16272 },
  phoneColdDish: { x: 6192, y: 12496 },
  deputyStart: { x: 6739, y: 15602, angle: 0 },
  ferroPort: { x: 7280, y: 23312 },
  ferroTruck: { x: 6919, y: 22420, angle: 3.14 },
  ferroDepot: { x: 4240, y: 23504 },
  phoneToOrder: { x: 8112, y: 26512 },
  targetResidential: { x: 7779, y: 15602, angle: 3.14 },
  targetIndustrial: { x: 3685, y: 17853, angle: 0 },
  targetChinatown: { x: 8245, y: 12446, angle: 3.14 },
  ferroYard: { x: 6384, y: 25808 },
  oilTruck: { x: 5625, y: 21914, angle: -1.57 },
  oilTruckGoal: { x: 7600, y: 8016 },
  ferroStrike: { x: 7312, y: 19632 },
  portBlock: { x: 8032, y: 20420 },
  phoneRat: { x: 3504, y: 16304 },
  informerCar: { x: 5863, y: 17045, angle: 0 },
  informerPhone: { x: 7600, y: 19152 },
  ferroLuggage: { x: 8304, y: 24496 },
  bodyCar: { x: 6235, y: 24016, angle: 1.57 },
  bodyDump: { x: 9392, y: 26576 }
};

const STORY_VEHICLES_ACT2 = {
  marketVan: { make: 'market' },
  qiuCar: { make: 'saloon', color: '#8e1f2f' },
  ferroTruck: { make: 'lorry' },
  oilTruck: { make: 'lorry' },
  orderIndustrial: { make: 'saloon', color: '#2f62b5' },
  orderResidential: { make: 'saloon', color: '#e3b81f' },
  orderChinatown: { make: 'saloon', color: '#2f8f4e' },
  informerCar: { make: 'saloon', color: '#e8e4da' },
  bodyCar: { make: 'saloon', color: '#1c1c22' }
};

if (typeof module !== 'undefined') {
  module.exports = { STORY_PLACES_ACT2, STORY_VEHICLES_ACT2 };
}
