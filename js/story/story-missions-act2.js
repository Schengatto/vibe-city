const STORY_QIU_TOUR_RULES = {
  slack: 1.5, anyCar: true, hits: { impact: 1.6, allowed: 2 }, hitLine: 'story.fiveOClock.lineHit'
};

function storyOrderedCarSteps(vehicle, place, firstLine) {
  return [
    { type: 'board', vehicle, place, line: `story.toOrder.line${firstLine}` },
    {
      type: 'reach', place: 'ferroYard', slack: 1.25, vehicle, hits: { impact: 2.0, allowed: 2 },
      line: `story.toOrder.line${firstLine + 1}`
    }
  ];
}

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
    id: 13, key: 'collector', act: 2, after: [11], reward: 400,
    trigger: { type: 'phone', place: 'phoneCollector', who: 'qiu' },
    steps: [
      { type: 'reach', place: 'shopOne', slack: 1.5, line: 'story.collector.line1' },
      { type: 'reach', place: 'shopTwo', slack: 1.25, line: 'story.collector.line2' },
      { type: 'reach', place: 'shopThree', slack: 1.25, line: 'story.collector.line3' },
      { type: 'reach', place: 'shopFour', slack: 1.25, line: 'story.collector.line4' },
      { type: 'reach', place: 'shopFiveFerro', slack: 1.25, line: 'story.collector.line5' },
      { type: 'say', who: 'shopkeeper', text: 'story.collector.say6', line: 'story.collector.line6' },
      { type: 'escape', place: 'shopFour', gunmen: 3, hunters: 1, line: 'story.collector.line7' }
    ]
  },
  {
    id: 14, key: 'paperDragon', act: 2, after: [12], reward: 450,
    trigger: { type: 'person', place: 'qiuDragon', who: 'qiu' },
    steps: [
      { type: 'defend', target: 'qiuCar', place: 'qiuCarDefend', waves: [2, 3, 4], line: 'story.paperDragon.line1' },
      { type: 'say', who: 'qiu', text: 'story.paperDragon.say2', line: 'story.paperDragon.line2' }
    ]
  },
  {
    id: 15, key: 'coldDish', act: 2, after: [13, 14], reward: 600,
    trigger: { type: 'phone', place: 'phoneColdDish', who: 'qiu' },
    steps: [
      { type: 'reach', place: 'deputyStart', rolling: true, radius: 900, line: 'story.coldDish.line1' },
      { type: 'stopCar', from: 'deputyStart', armored: true, line: 'story.coldDish.line2' },
      { type: 'say', who: 'qiu', text: 'story.coldDish.say3', line: 'story.coldDish.line3' }
    ]
  },
  {
    id: 16, key: 'nightHaul', act: 2, after: [9], reward: 350,
    trigger: { type: 'person', place: 'ferroPort', who: 'ferro' },
    steps: [
      { type: 'board', vehicle: 'ferroTruck', place: 'ferroTruck', line: 'story.nightHaul.line1' },
      {
        type: 'reach', place: 'ferroDepot', slack: 1.25, vehicle: 'ferroTruck', cargo: 60,
        line: 'story.nightHaul.line2'
      },
      { type: 'say', who: 'ferro', text: 'story.nightHaul.say3', line: 'story.nightHaul.line3' }
    ]
  },
  {
    id: 17, key: 'toOrder', act: 2, after: [16], reward: 500,
    trigger: { type: 'phone', place: 'phoneToOrder', who: 'ferro' },
    steps: [
      ...storyOrderedCarSteps('orderIndustrial', 'targetIndustrial', 1),
      ...storyOrderedCarSteps('orderResidential', 'targetResidential', 3),
      ...storyOrderedCarSteps('orderChinatown', 'targetChinatown', 5),
      { type: 'say', who: 'ferro', text: 'story.toOrder.say7', line: 'story.toOrder.line7' }
    ]
  },
  {
    id: 18, key: 'oilLeak', act: 2, after: [16], reward: 400,
    trigger: { type: 'car', place: 'oilTruck', vehicle: 'oilTruck' },
    steps: [
      {
        type: 'reach', place: 'oilTruckGoal', rolling: true, slack: 1.25, vehicle: 'oilTruck', trail: true, holdStars: 2,
        line: 'story.oilLeak.line1'
      },
      { type: 'say', who: 'ferro', text: 'story.oilLeak.say2', line: 'story.oilLeak.line2' }
    ]
  },
  {
    id: 19, key: 'strike', act: 2, after: [17], reward: 500,
    trigger: { type: 'person', place: 'ferroStrike', who: 'ferro' },
    steps: [
      { type: 'blockade', place: 'portBlock', vehicles: 3, ticks: 7200, hunters: 2, line: 'story.strike.line1' },
      { type: 'say', who: 'ferro', text: 'story.strike.say2', line: 'story.strike.line2' }
    ]
  },
  {
    id: 20, key: 'theRat', act: 2, after: [18], reward: 350,
    trigger: { type: 'phone', place: 'phoneRat', who: 'ferro' },
    steps: [
      {
        type: 'reach', place: 'informerCar', rolling: true, radius: 400, line: 'story.theRat.line1',
        props: { vehicle: { vehicle: 'informerCar', place: 'informerCar' } }
      },
      { type: 'tail', target: 'informerCar', place: 'informerPhone', line: 'story.theRat.line2' },
      { type: 'reach', place: 'informerPhone', onFoot: true, booth: true, line: 'story.theRat.line3' },
      { type: 'say', who: 'iris', text: 'story.theRat.say4', line: 'story.theRat.line4' }
    ]
  },
  {
    id: 21, key: 'heavyLuggage', act: 2, after: [19, 20], reward: 500,
    trigger: { type: 'person', place: 'ferroLuggage', who: 'ferro' },
    steps: [
      { type: 'board', vehicle: 'bodyCar', place: 'bodyCar', notWanted: true, line: 'story.heavyLuggage.line1' },
      {
        type: 'reach', place: 'bodyDump', slack: 1.5, vehicle: 'bodyCar', failWanted: true,
        line: 'story.heavyLuggage.line2'
      },
      { type: 'say', who: 'ferro', text: 'story.heavyLuggage.say3', line: 'story.heavyLuggage.line3' }
    ]
  },
  {
    id: 22, key: 'milosDog', act: 2, after: [9], reward: 250,
    trigger: { type: 'phone', place: 'phoneDog', who: 'iris' },
    steps: [
      {
        type: 'search', place: 'searchCentre', radius: 1000, line: 'story.milosDog.line1',
        finds: [
          { key: 'car', place: 'hideCar', vehicle: 'miloCar' }, { key: 'dog', place: 'hideDog' },
          { key: 'key', place: 'hideKey' }
        ]
      },
      { type: 'say', who: 'iris', text: 'story.milosDog.say2', line: 'story.milosDog.line2' }
    ]
  },
  {
    id: 23, key: 'noisyNeighbours', act: 2, after: [22], reward: 350, optional: true,
    trigger: { type: 'person', place: 'neighbour', who: 'neighbour' },
    steps: [
      {
        type: 'wreckCars', vehicles: ['gangCarOne', 'gangCarTwo', 'gangCarThree', 'gangCarFour'], seconds: 96,
        line: 'story.noisyNeighbours.line1'
      },
      { type: 'say', who: 'neighbour', text: 'story.noisyNeighbours.say2', line: 'story.noisyNeighbours.line2' }
    ]
  },
  {
    id: 24, key: 'drivingSchool', act: 2, after: [22], reward: 350, optional: true,
    trigger: { type: 'car', place: 'smallCar', vehicle: 'smallCar' },
    steps: [
      { type: 'reach', place: 'bankStop', slack: 1.5, vehicle: 'smallCar', line: 'story.drivingSchool.line1' },
      { type: 'say', who: 'lady', text: 'story.drivingSchool.say2', line: 'story.drivingSchool.line2' },
      { type: 'loseCops', stars: 2, vehicle: 'smallCar', line: 'story.drivingSchool.line3' },
      { type: 'reach', place: 'smallCarHome', slack: 1.5, vehicle: 'smallCar', line: 'story.drivingSchool.line4' },
      { type: 'say', who: 'lady', text: 'story.drivingSchool.say5', line: 'story.drivingSchool.line5' }
    ]
  },
  {
    id: 25, key: 'tableForThree', act: 2, after: [15, 21, 22], reward: 700,
    trigger: { type: 'person', place: 'restaurantQiu', who: 'qiu' },
    steps: [
      {
        type: 'say', who: 'ferro', text: 'story.tableForThree.say1', line: 'story.tableForThree.line1',
        props: { people: [{ who: 'qiu', place: 'restaurantQiu' }, { who: 'ferro', place: 'restaurantFerro' }] },
        keepProps: true
      },
      {
        type: 'choose', key: 'ally', place: 'restaurantTable', seconds: 40, line: 'story.tableForThree.line2',
        options: [{ id: 'qiu', place: 'restaurantQiu' }, { id: 'ferro', place: 'restaurantFerro' }]
      },
      {
        type: 'escape', hunters: 2, line: 'story.tableForThree.line3',
        byChoice: { qiu: { place: 'escapeQiu' }, ferro: { place: 'escapeFerro' } }
      },
      {
        type: 'say', line: 'story.tableForThree.line4',
        byChoice: {
          qiu: { who: 'qiu', text: 'story.tableForThree.say4Qiu' },
          ferro: { who: 'ferro', text: 'story.tableForThree.say4Ferro' }
        }
      }
    ]
  }
];

if (typeof module !== 'undefined') {
  module.exports = { STORY_MISSIONS_ACT2 };
}
