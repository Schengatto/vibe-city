const STORY_TILE_SIZE = 32;
const STORY_ACT2_PLACE_DATA = typeof STORY_PLACES_ACT2 !== 'undefined'
  ? { STORY_PLACES_ACT2, STORY_VEHICLES_ACT2 } : require('./story-places-act2.js');
const STORY_ACT3_PLACE_DATA = typeof STORY_PLACES_ACT3 !== 'undefined'
  ? { STORY_PLACES_ACT3, STORY_VEHICLES_ACT3 } : require('./story-places-act3.js');

function storyTileCenter(tileX, tileY) {
  return { x: (tileX + 0.5) * STORY_TILE_SIZE, y: (tileY + 0.5) * STORY_TILE_SIZE };
}

const STORY_PLACES = {
  spawnPhone: storyTileCenter(196, 106),
  miloHouse: storyTileCenter(90, 79),
  sal: storyTileCenter(203, 150),
  dropOne: storyTileCenter(237, 120),
  dropTwo: storyTileCenter(155, 71),
  dropThree: storyTileCenter(126, 139),
  taxiStand: { x: 7243, y: 4755, angle: 1.57 },
  taxiDrop: storyTileCenter(174, 190),
  midtownPhone: storyTileCenter(174, 127),
  bankLot: storyTileCenter(133, 100),
  bankLotCar: { x: 4256, y: 3260, angle: 0 },
  salGarage: storyTileCenter(215, 193),
  uptownPhone: storyTileCenter(150, 73),
  hospitalCar: { x: 3282, y: 3144, angle: 1.57 },
  woundedMan: storyTileCenter(180, 203),
  doctor: storyTileCenter(237, 78),
  accountantCar: { x: 5032, y: 4946, angle: 3.14 },
  fireEngine: { x: 5735, y: 5288, angle: -1.57 },
  paydayPhone: storyTileCenter(220, 134),
  chinatown: storyTileCenter(199, 268),
  fireOne: { x: 6384, y: 4688 },
  fireTwo: { x: 6416, y: 4752 },
  fireThree: { x: 6384, y: 4816 },
  ...STORY_ACT2_PLACE_DATA.STORY_PLACES_ACT2,
  ...STORY_ACT3_PLACE_DATA.STORY_PLACES_ACT3
};

const STORY_VEHICLES = {
  taxi: { make: 'taxi' },
  patrolCar: { make: 'police' },
  ambulance: { make: 'hospital' },
  fireEngine: { make: 'fire' },
  armoredVan: { make: 'bank' },
  accountantCar: { make: 'saloon' },
  ...STORY_ACT2_PLACE_DATA.STORY_VEHICLES_ACT2,
  ...STORY_ACT3_PLACE_DATA.STORY_VEHICLES_ACT3
};

function storyPlace(key) {
  if (!Object.prototype.hasOwnProperty.call(STORY_PLACES, key)) {
    throw new Error('Unknown story place: ' + key);
  }
  return STORY_PLACES[key];
}

if (typeof module !== 'undefined') {
  module.exports = { STORY_PLACES, STORY_VEHICLES, storyPlace };
}
