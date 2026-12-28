const STORY_MISSIONS_ACT3 = [
  {
    id: 26, key: 'businessCard', act: 3, after: [25], reward: 300,
    trigger: { type: 'car', place: 'spiderStart', vehicle: 'spider' },
    steps: [
      {
        type: 'reach', place: 'lambertiHotel', slack: 1.25, vehicle: 'spider',
        hits: { impact: 2.5, allowed: 0 }, line: 'story.businessCard.line1'
      },
      { type: 'say', who: 'lamberti', text: 'story.businessCard.say2', line: 'story.businessCard.line2' }
    ]
  },
  {
    id: 27, key: 'guestsOfHonour', act: 3, after: [26], reward: 350,
    trigger: { type: 'person', place: 'lambertiLobby', who: 'lamberti' },
    steps: [
      {
        type: 'passengers', seats: 2, apart: ['guestOne', 'guestTwo'], anyCar: true, line: 'story.guestsOfHonour.line1',
        guests: [
          { id: 'guestOne', pickup: 'guestOnePickup', stop: 'guestOneStop' },
          { id: 'guestTwo', pickup: 'guestTwoPickup', stop: 'guestTwoStop' },
          { id: 'guestThree', pickup: 'guestThreePickup', stop: 'guestThreeStop' }
        ]
      },
      { type: 'say', who: 'lamberti', text: 'story.guestsOfHonour.say2', line: 'story.guestsOfHonour.line2' }
    ]
  },
  {
    id: 28, key: 'nineteenthHole', act: 3, after: [27], reward: 400,
    trigger: { type: 'phone', place: 'phoneNineteenth', who: 'lamberti' },
    steps: [
      { type: 'reach', place: 'golfBriefcase', slack: 1.9, line: 'story.nineteenthHole.line1' },
      { type: 'reach', place: 'golfExitWest', slack: 1.25, roadblocks: ['golfEast'], line: 'story.nineteenthHole.line2' },
      { type: 'say', who: 'lamberti', text: 'story.nineteenthHole.say3', line: 'story.nineteenthHole.line3' }
    ]
  },
  {
    id: 29, key: 'charityAuction', act: 3, after: [27], reward: 450,
    trigger: { type: 'phone', place: 'phoneAuction', who: 'lamberti' },
    steps: [
      { type: 'rob', places: ['garageOne', 'garageTwo', 'garageThree', 'garageFour'], clock: 45, line: 'story.charityAuction.line1' },
      { type: 'say', who: 'lamberti', text: 'story.charityAuction.say2', line: 'story.charityAuction.line2' }
    ]
  },
  {
    id: 30, key: 'rally', act: 3, after: [28], reward: 450,
    trigger: { type: 'car', place: 'rallyBus', vehicle: 'rallyBus' },
    steps: [
      {
        type: 'reach', place: 'busRouteEnd', rolling: true, vehicle: 'rallyBus',
        speedBomb: { arm: 3.0, armAfter: 600, floor: 2.0, grace: 240 }, line: 'story.rally.line1'
      },
      { type: 'say', who: 'lamberti', text: 'story.rally.say2', line: 'story.rally.line2' }
    ]
  },
  {
    id: 31, key: 'voteTrading', act: 3, after: [29, 30], reward: 500,
    trigger: { type: 'person', place: 'lambertiCampaign', who: 'lamberti' },
    steps: [
      { type: 'reach', place: 'envelopeOne', slack: 1.9, line: 'story.voteTrading.line1' },
      { type: 'reach', place: 'envelopeTwo', slack: 1.25, line: 'story.voteTrading.line2' },
      { type: 'reach', place: 'envelopeThree', slack: 1.25, line: 'story.voteTrading.line3' },
      { type: 'say', who: 'harlan', text: 'story.voteTrading.say4', line: 'story.voteTrading.line4' },
      { type: 'escape', place: 'lambertiCampaign', gunmen: 2, hunters: 2, holdStars: 2, line: 'story.voteTrading.line5' },
      { type: 'say', who: 'lamberti', text: 'story.voteTrading.say6', line: 'story.voteTrading.line6' }
    ]
  }
];

if (typeof module !== 'undefined') {
  module.exports = { STORY_MISSIONS_ACT3 };
}
