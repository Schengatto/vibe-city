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
  golfExitWest: { x: 8400, y: 10896 },
  phoneAuction: { x: 17488, y: 16272 },
  garageOne: { x: 11600, y: 16080 },
  garageTwo: { x: 13232, y: 16080 },
  garageThree: { x: 12560, y: 16688 },
  garageFour: { x: 11792, y: 16688 },
  rallyBus: { x: 17643, y: 7205, angle: 0 },
  busRouteEnd: { x: 17744, y: 15312 },
  lambertiCampaign: { x: 17712, y: 11632 },
  envelopeOne: { x: 19184, y: 7248 },
  envelopeTwo: { x: 19088, y: 14576 },
  envelopeThree: { x: 17488, y: 21360 },
  phoneAnonymous: { x: 19408, y: 16752 },
  chainPhoneOne: { x: 18000, y: 11472 },
  chainPhoneTwo: { x: 19024, y: 5488 },
  chainPhoneThree: { x: 17712, y: 14576 },
  chainPhoneFour: { x: 17584, y: 22288 },
  veraNewsroom: { x: 17712, y: 6192 },
  lambertiCar: { x: 19465, y: 11808, angle: -1.57 },
  harlanKraneMeeting: { x: 13296, y: 10864 },
  meetingHarlan: { x: 13232, y: 10864 },
  meetingKrane: { x: 13360, y: 10864 },
  newsVan: { x: 17375, y: 7205, angle: 0 },
  newspaperOne: { x: 19088, y: 3888 },
  newspaperTwo: { x: 17968, y: 9744 },
  newspaperThree: { x: 19408, y: 13936 },
  newspaperFour: { x: 17776, y: 18992 },
  newspaperFive: { x: 17296, y: 23504 },
  newspaperSix: { x: 16464, y: 24912 },
  veraHideout: { x: 17456, y: 13008 }
};

const STORY_VEHICLES_ACT3 = {
  spider: { make: 'spider' },
  rallyBus: { make: 'bus' },
  lambertiCar: { make: 'saloon', color: '#20242c' },
  newsVan: { make: 'market' }
};

if (typeof module !== 'undefined') {
  module.exports = { STORY_PLACES_ACT3, STORY_VEHICLES_ACT3 };
}
