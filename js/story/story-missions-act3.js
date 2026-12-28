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
  }
];

if (typeof module !== 'undefined') {
  module.exports = { STORY_MISSIONS_ACT3 };
}
