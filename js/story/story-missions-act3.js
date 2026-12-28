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
  }
];

if (typeof module !== 'undefined') {
  module.exports = { STORY_MISSIONS_ACT3 };
}
