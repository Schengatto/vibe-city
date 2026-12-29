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
  },
  {
    id: 32, key: 'anonymousSource', act: 3, after: [26], reward: 350,
    trigger: { type: 'phone', place: 'phoneAnonymous', who: 'source' },
    steps: [
      { type: 'reach', place: 'chainPhoneOne', slack: 1.9, onFoot: true, booth: true, line: 'story.anonymousSource.line1' },
      { type: 'reach', place: 'chainPhoneTwo', slack: 1.25, onFoot: true, booth: true, line: 'story.anonymousSource.line2' },
      { type: 'reach', place: 'chainPhoneThree', slack: 1.25, onFoot: true, booth: true, line: 'story.anonymousSource.line3' },
      { type: 'reach', place: 'chainPhoneFour', slack: 1.25, onFoot: true, booth: true, line: 'story.anonymousSource.line4' },
      { type: 'say', who: 'source', text: 'story.anonymousSource.say5', line: 'story.anonymousSource.line5' }
    ]
  },
  {
    id: 33, key: 'frontPage', act: 3, after: [32], reward: 400,
    trigger: { type: 'person', place: 'veraNewsroom', who: 'vera' },
    steps: [
      {
        type: 'reach', place: 'lambertiCar', rolling: true, radius: 400, line: 'story.frontPage.line1',
        props: { vehicle: { vehicle: 'lambertiCar', place: 'lambertiCar' } }
      },
      {
        type: 'tail', target: 'lambertiCar', place: 'harlanKraneMeeting', keepProps: true, line: 'story.frontPage.line2',
        props: { people: [{ who: 'harlan', place: 'meetingHarlan' }, { who: 'krane', place: 'meetingKrane' }] }
      },
      { type: 'say', who: 'harlan', text: 'story.frontPage.say3', keepProps: true, line: 'story.frontPage.line3' },
      { type: 'say', who: 'krane', text: 'story.frontPage.say4', line: 'story.frontPage.line4' }
    ]
  },
  {
    id: 34, key: 'specialEdition', act: 3, after: [33], reward: 500,
    trigger: { type: 'car', place: 'newsVan', vehicle: 'newsVan' },
    steps: [
      { type: 'reach', place: 'newspaperOne', slack: 1.5, vehicle: 'newsVan', chased: { cars: 2 }, line: 'story.specialEdition.line1' },
      { type: 'reach', place: 'newspaperTwo', slack: 1.5, vehicle: 'newsVan', chased: { cars: 2 }, line: 'story.specialEdition.line2' },
      { type: 'reach', place: 'newspaperThree', slack: 1.5, vehicle: 'newsVan', chased: { cars: 2 }, line: 'story.specialEdition.line3' },
      { type: 'reach', place: 'newspaperFour', slack: 1.5, vehicle: 'newsVan', chased: { cars: 2 }, line: 'story.specialEdition.line4' },
      { type: 'reach', place: 'newspaperFive', slack: 1.5, vehicle: 'newsVan', chased: { cars: 2 }, line: 'story.specialEdition.line5' },
      { type: 'reach', place: 'newspaperSix', slack: 1.5, vehicle: 'newsVan', chased: { cars: 2 }, line: 'story.specialEdition.line6' },
      { type: 'say', who: 'vera', text: 'story.specialEdition.say7', line: 'story.specialEdition.line7' }
    ]
  },
  {
    id: 35, key: 'protectedSource', act: 3, after: [34], reward: 450,
    trigger: { type: 'person', place: 'veraHideout', who: 'vera' },
    steps: [
      {
        type: 'reach', place: 'veraHideout', anyCar: true, line: 'story.protectedSource.line1',
        props: { person: { who: 'vera', place: 'veraHideout' } }
      },
      { type: 'reach', place: 'veraNewsroom', slack: 1.5, anyCar: true, chased: { cars: 2 }, line: 'story.protectedSource.line2' },
      { type: 'say', who: 'vera', text: 'story.protectedSource.say3', line: 'story.protectedSource.line3' }
    ]
  },
  {
    id: 36, key: 'theBadge', act: 3, after: [31], reward: 500,
    trigger: { type: 'person', place: 'harlanBadge', who: 'harlan' },
    steps: [
      { type: 'reach', place: 'fleeingCarOne', rolling: true, radius: 1100, line: 'story.theBadge.line1' },
      { type: 'stopCar', from: 'fleeingCarOne', line: 'story.theBadge.line2' },
      { type: 'reach', place: 'fleeingCarTwo', rolling: true, radius: 1100, line: 'story.theBadge.line3' },
      { type: 'stopCar', from: 'fleeingCarTwo', line: 'story.theBadge.line4' },
      { type: 'reach', place: 'fleeingCarThree', rolling: true, radius: 1100, line: 'story.theBadge.line5' },
      { type: 'stopCar', from: 'fleeingCarThree', line: 'story.theBadge.line6' },
      { type: 'say', who: 'harlan', text: 'story.theBadge.say7', line: 'story.theBadge.line7' }
    ]
  },
  {
    id: 37, key: 'lostEvidence', act: 3, after: [36], reward: 500,
    trigger: { type: 'phone', place: 'phoneEvidence', who: 'harlan' },
    steps: [
      { type: 'board', place: 'evidenceVan', vehicle: 'evidenceVan', stars: 2, line: 'story.lostEvidence.line1' },
      { type: 'reach', place: 'burnLot', slack: 1.5, vehicle: 'evidenceVan', line: 'story.lostEvidence.line2' },
      { type: 'burnCar', car: 'evidenceVan', place: 'burnLot', distance: 100, line: 'story.lostEvidence.line3' },
      {
        type: 'reach', place: 'veraHideout', keepProps: true, line: 'story.lostEvidence.line4',
        props: { person: { who: 'vera', place: 'veraHideout' } }
      },
      { type: 'say', who: 'vera', text: 'story.lostEvidence.say5', line: 'story.lostEvidence.line5' }
    ]
  },
  {
    id: 38, key: 'doubleShift', act: 3, after: [36], reward: 400, optional: true,
    trigger: { type: 'car', place: 'patrolDouble', vehicle: 'patrolDouble' },
    steps: [
      {
        type: 'reach', place: 'prisonerCell', vehicle: 'patrolDouble', notWanted: true,
        disguise: { impact: 2.5, stars: 3 }, line: 'story.doubleShift.line1',
        props: { person: { who: 'prisoner', place: 'prisonerCell' } }
      },
      {
        type: 'reach', place: 'prisonerSafeHouse', slack: 1.25, vehicle: 'patrolDouble',
        disguise: { impact: 2.5, stars: 3 }, line: 'story.doubleShift.line2'
      },
      { type: 'say', who: 'prisoner', text: 'story.doubleShift.say3', line: 'story.doubleShift.line3' }
    ]
  },
  {
    id: 39, key: 'electionNight', act: 3, after: [35, 37], reward: 700,
    trigger: { type: 'person', place: 'veraElection', who: 'vera' },
    steps: [
      {
        type: 'reach', place: 'southBridge', rolling: true, roadblocks: ['golfEast', 'coralEast', 'pelican'],
        holdStars: 5, chased: { cars: 2, whenPoliceOff: true }, line: 'story.electionNight.line1',
        props: { vehicle: { vehicle: 'electionCar', place: 'electionCar', otherPlaces: ['electionCarSpare'] } }
      },
      {
        type: 'reach', place: 'electionGoal', rolling: true, roadblocks: ['golfEast', 'coralEast', 'pelican'],
        holdStars: 5, chased: { cars: 2, whenPoliceOff: true }, line: 'story.electionNight.line2'
      }
    ]
  }
];

if (typeof module !== 'undefined') {
  module.exports = { STORY_MISSIONS_ACT3 };
}
