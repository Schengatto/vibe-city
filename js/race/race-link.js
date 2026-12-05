const raceTrackIndexByCode = code => RACE_CATALOGUE.findIndex(track => track.code === code);

registerChallengeLinkMode('race', {
  keys: ['r'],
  validate: payload => raceTrackIndexByCode(payload.r) >= 0 || 'race',
  toRunConfig: payload => ({
    runConfig: { mode: 'race', roomCode: payload.r, race: raceTrackIndexByCode(payload.r), ghost: 'pb', mutators: [] },
    practice: false,
  }),
  describe: payload => {
    const race = raceTrackIndexByCode(payload.r);
    return { titleKey: 'ch.what.race', params: { race, roomCode: payload.r, time: RACE_CATALOGUE[race].time } };
  },
});
