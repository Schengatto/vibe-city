const STORY_QIU_TOUR_RULES = {
  slack: 1.5, anyCar: true, hits: { impact: 1.6, allowed: 2 }, hitLine: 'story.fiveOClock.lineHit'
};

const STORY_MISSIONS_ACT2 = [
  {
    id: 10, key: 'fiveOClock', act: 2, after: [9], reward: 300,
    trigger: { type: 'person', place: 'qiu', who: 'qiu' },
    steps: [
      {
        type: 'reach', place: 'qiu', anyCar: true, line: 'story.fiveOClock.line1',
        props: { person: { who: 'qiu', place: 'qiu' } }
      },
      { type: 'reach', place: 'qiuTourOne', ...STORY_QIU_TOUR_RULES, line: 'story.fiveOClock.line2' },
      { type: 'reach', place: 'qiuTourTwo', ...STORY_QIU_TOUR_RULES, line: 'story.fiveOClock.line3' },
      { type: 'reach', place: 'qiuTourThree', ...STORY_QIU_TOUR_RULES, line: 'story.fiveOClock.line4' },
      { type: 'say', who: 'qiu', text: 'story.fiveOClock.say5', line: 'story.fiveOClock.line5' }
    ]
  },
  {
    id: 11, key: 'blackMarket', act: 2, after: [10], reward: 350,
    trigger: { type: 'phone', place: 'phoneBlackMarket', who: 'qiu' },
    steps: [
      {
        type: 'contest', gunmen: 2, line: 'story.blackMarket.line1',
        crates: [
          { place: 'crateTwo', ticks: 1420 }, { place: 'crateFour', ticks: 2500 },
          { place: 'crateThree', ticks: 4000 }, { place: 'crateOne', ticks: 4900 }
        ]
      },
      { type: 'say', who: 'qiu', text: 'story.blackMarket.say2', line: 'story.blackMarket.line2' }
    ]
  },
  {
    id: 12, key: 'fireworks', act: 2, after: [10], reward: 400,
    trigger: { type: 'car', place: 'marketVan', vehicle: 'marketVan' },
    steps: [
      {
        type: 'reach', place: 'fireworksDrop', slack: 1.25, vehicle: 'marketVan',
        hits: { impact: 2.0, allowed: 3 }, line: 'story.fireworks.line1'
      },
      { type: 'say', who: 'qiu', text: 'story.fireworks.say2', line: 'story.fireworks.line2' }
    ]
  },
  {
    id: 14, key: 'paperDragon', act: 2, after: [12], reward: 450,
    trigger: { type: 'person', place: 'qiuDragon', who: 'qiu' },
    steps: [
      { type: 'defend', target: 'qiuCar', place: 'qiuCarDefend', waves: [2, 3, 4], line: 'story.paperDragon.line1' },
      { type: 'say', who: 'qiu', text: 'story.paperDragon.say2', line: 'story.paperDragon.line2' }
    ]
  }
];

if (typeof module !== 'undefined') {
  module.exports = { STORY_MISSIONS_ACT2 };
}
