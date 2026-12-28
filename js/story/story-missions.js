const STORY_TOTAL = 56;

const STORY_MISSIONS = [
  {
    id: 1, key: 'firstRing', act: 1, after: [], reward: 100,
    trigger: { type: 'phone', place: 'spawnPhone', who: 'iris' },
    steps: [
      { type: 'reach', place: 'miloHouse', slack: 1.5, line: 'story.firstRing.line1' },
      { type: 'reach', place: 'miloHouse', onFoot: true, line: 'story.firstRing.line2' },
      { type: 'say', who: 'iris', text: 'story.firstRing.say3', line: 'story.firstRing.line3' }
    ]
  },
  {
    id: 2, key: 'hotDelivery', act: 1, after: [1], reward: 250,
    trigger: { type: 'person', place: 'sal', who: 'sal' },
    steps: [
      { type: 'reach', place: 'dropOne', slack: 1.5, line: 'story.hotDelivery.line1' },
      { type: 'reach', place: 'dropTwo', slack: 1.25, line: 'story.hotDelivery.line2' },
      { type: 'reach', place: 'dropThree', slack: 1.25, line: 'story.hotDelivery.line3' },
      { type: 'escape', place: 'sal', gunmen: 1, hunters: 0, line: 'story.hotDelivery.line4' }
    ]
  },
  {
    id: 3, key: 'unplannedStop', act: 1, after: [1], reward: 250,
    trigger: { type: 'car', place: 'taxiStand', vehicle: 'taxi' },
    steps: [
      { type: 'loseCops', stars: 2, vehicle: 'taxi', line: 'story.unplannedStop.line1' },
      { type: 'reach', place: 'taxiDrop', slack: 1.25, vehicle: 'taxi', line: 'story.unplannedStop.line2' },
      { type: 'say', who: 'passenger', text: 'story.unplannedStop.say3', line: 'story.unplannedStop.line3' }
    ]
  },
  {
    id: 4, key: 'borrowedCar', act: 1, after: [2], reward: 300,
    trigger: { type: 'phone', place: 'midtownPhone', who: 'iris' },
    steps: [
      { type: 'board', vehicle: 'patrolCar', place: 'bankLotCar', stars: 1, line: 'story.borrowedCar.line1' },
      { type: 'loseCops', vehicle: 'patrolCar', line: 'story.borrowedCar.line2' },
      { type: 'reach', place: 'salGarage', vehicle: 'patrolCar', line: 'story.borrowedCar.line3' },
      { type: 'say', who: 'radio', text: 'story.borrowedCar.say4', line: 'story.borrowedCar.line4' }
    ]
  },
  {
    id: 5, key: 'codeRed', act: 1, after: [3], reward: 350,
    trigger: { type: 'phone', place: 'uptownPhone', who: 'iris' },
    steps: [
      { type: 'board', vehicle: 'ambulance', place: 'hospitalCar', line: 'story.codeRed.line1' },
      {
        type: 'reach', place: 'woundedMan', vehicle: 'ambulance', line: 'story.codeRed.line2',
        props: { person: { who: 'wounded', place: 'woundedMan' } }
      },
      {
        type: 'reach', place: 'doctor', vehicle: 'ambulance', slack: 1.25, maxDamage: 0.35,
        line: 'story.codeRed.line3'
      },
      { type: 'say', who: 'wounded', text: 'story.codeRed.say4', line: 'story.codeRed.line4' }
    ]
  },
  {
    id: 6, key: 'accountant', act: 1, after: [4], reward: 400,
    trigger: { type: 'person', place: 'sal', who: 'sal' },
    steps: [
      {
        type: 'reach', place: 'accountantCar', rolling: true, radius: 400, line: 'story.accountant.line1',
        props: { vehicle: { vehicle: 'accountantCar', place: 'accountantCar' } }
      },
      { type: 'tail', target: 'accountantCar', place: 'bankLot', line: 'story.accountant.line2' },
      { type: 'say', who: 'accountant', text: 'story.accountant.say3', line: 'story.accountant.line3' }
    ]
  },
  {
    id: 7, key: 'friendlyFire', act: 1, after: [5], reward: 450,
    trigger: { type: 'car', place: 'fireEngine', vehicle: 'fireEngine' },
    steps: [
      {
        type: 'reach', place: 'sal', vehicle: 'fireEngine', slack: 1.5, line: 'story.friendlyFire.line1',
        props: { fires: ['fireOne', 'fireTwo', 'fireThree'] }
      },
      { type: 'extinguish', vehicle: 'fireEngine', line: 'story.friendlyFire.line2' },
      { type: 'stopCar', from: 'sal', line: 'story.friendlyFire.line3' },
      { type: 'say', who: 'iris', text: 'story.friendlyFire.say4', line: 'story.friendlyFire.line4' }
    ]
  },
  {
    id: 8, key: 'payday', act: 1, after: [6, 7], reward: 0,
    trigger: { type: 'phone', place: 'paydayPhone', who: 'iris' },
    steps: [
      { type: 'board', vehicle: 'armoredVan', place: 'bankLotCar', stars: 3, line: 'story.payday.line1' },
      { type: 'respray', place: 'salGarage', vehicle: 'armoredVan', line: 'story.payday.line2' },
      { type: 'say', who: 'iris', text: 'story.payday.say3', line: 'story.payday.line3' }
    ]
  },
  {
    id: 9, key: 'salsBill', act: 1, after: [8], reward: 500,
    trigger: { type: 'person', place: 'sal', who: 'sal' },
    steps: [
      { type: 'escape', place: 'chinatown', gunmen: 3, hunters: 2, line: 'story.salsBill.line1' },
      { type: 'say', who: 'iris', text: 'story.salsBill.say2', line: 'story.salsBill.line2' }
    ]
  },
  ...(typeof STORY_MISSIONS_ACT2 !== 'undefined' ? STORY_MISSIONS_ACT2 : require('./story-missions-act2.js').STORY_MISSIONS_ACT2),
  ...(typeof STORY_MISSIONS_ACT3 !== 'undefined' ? STORY_MISSIONS_ACT3 : require('./story-missions-act3.js').STORY_MISSIONS_ACT3)
];

if (typeof module !== 'undefined') {
  module.exports = { STORY_TOTAL, STORY_MISSIONS };
}
