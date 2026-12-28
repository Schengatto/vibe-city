const STORY_PLACES_ACT3 = {
  spiderStart: { x: 8795, y: 11148, angle: -1.57 },
  lambertiHotel: { x: 19728, y: 10896 },
  lambertiLobby: { x: 19696, y: 10256 },
  guestOnePickup: { x: 19408, y: 8304 },
  guestTwoPickup: { x: 19408, y: 13200 },
  guestThreePickup: { x: 19408, y: 16272 },
  guestOneStop: { x: 17712, y: 12304 },
  guestTwoStop: { x: 17776, y: 9008 },
  guestThreeStop: { x: 17616, y: 17680 },
  phoneNineteenth: { x: 17488, y: 10256 },
  golfBriefcase: { x: 14032, y: 10864 },
  golfExitWest: { x: 8400, y: 10896 }
};

const STORY_VEHICLES_ACT3 = {
  spider: { make: 'spider' }
};

if (typeof module !== 'undefined') {
  module.exports = { STORY_PLACES_ACT3, STORY_VEHICLES_ACT3 };
}
