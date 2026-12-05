const CHALLENGE_LINK_CARD_FIELDS = { who: 'challengeLinkWho', what: 'challengeLinkWhat', rules: 'challengeLinkRules', practiceNote: 'challengeLinkPractice' };
const CHALLENGE_LINK_RULE_SEPARATOR = ' · ';

function challengeLinkJobLabel(job) {
  return ((CHALLENGE_JOB_GLYPHS[job] || '') + ' ' + t('shift.job.' + job)).trim();
}

function challengeLinkShiftCity(roomCode) {
  const sizeKey = typeof publicGameSizeKey === 'function' ? publicGameSizeKey(roomCode) : '';
  return sizeKey ? t('ch.citySize', { size: t(sizeKey).toLowerCase() }) : '';
}

function challengeLinkShiftDetails(link) {
  const params = link.describe.params;
  const rules = t('ch.rulesShift', {
    minutes: params.minutes,
    city: challengeLinkShiftCity(link.runConfig.roomCode),
    violence: t(params.violence ? 'sum.violenceOn' : 'sum.violenceOff'),
  });
  return {
    what: t(link.describe.titleKey, { job: challengeLinkJobLabel(params.job) }),
    rules: rules.split(CHALLENGE_LINK_RULE_SEPARATOR).filter(Boolean).join(CHALLENGE_LINK_RULE_SEPARATOR),
  };
}

function challengeLinkDefinitionDetails(link) {
  const definition = challengeById(link.describe.params.challengeId);
  return {
    what: t(link.describe.titleKey, { job: challengeLinkJobLabel(definition.job), period: challengePeriodLabel(definition) }),
    rules: t('ch.rulesChallenge', {
      minutes: definition.minutes, city: t('chal.city.' + link.mode).toLowerCase(), mutators: challengeMutatorsText(definition),
    }),
  };
}

const challengeLinkSurvivalDetails = link => ({ what: t(link.describe.titleKey), rules: t('ch.rulesSurvival') });

function challengeLinkRaceDetails(link) {
  const { race, roomCode, time } = link.describe.params;
  return {
    what: t(link.describe.titleKey, { track: t('race.track.' + race) }),
    rules: t('ch.rulesRace', { time: t('race.time.' + time), city: t('ch.citySize', { size: t('race.size.' + roomCode[0]) }) }),
  };
}

function challengeLinkDetails(link) {
  if (link.mode === 'survival') return challengeLinkSurvivalDetails(link);
  if (link.mode === 'race') return challengeLinkRaceDetails(link);
  return link.mode === 'shift' ? challengeLinkShiftDetails(link) : challengeLinkDefinitionDetails(link);
}

function challengeLinkCardText(link) {
  const details = challengeLinkDetails(link);
  return {
    who: t('ch.from', { name: link.runConfig.target.from }),
    what: t('ch.beat', { score: formatRunValue(link.mode, link.runConfig.target.score), what: details.what }),
    rules: details.rules,
    practiceNote: challengeLinkPracticeNote(link),
  };
}

function isUnarmedShiftLink(link) {
  return link.mode === 'shift' && link.payload.k !== 1;
}

function challengeLinkPracticeNote(link) {
  if (isUnarmedShiftLink(link)) return t('ch.practiceNoteNoViolence');
  return link.practice ? t('ch.practiceNote') : '';
}

function challengeLinkRunConfig(link) {
  if (link.mode === 'shift') {
    const shiftConfig = Object.assign({}, link.runConfig, { violence: link.payload.k === 1 });
    if (isUnarmedShiftLink(link)) shiftConfig.practice = true;
    return shiftConfig;
  }
  const config = Object.assign({}, link.runConfig);
  if (link.mode === 'survival' || link.mode === 'race') return config;
  if (currentChallengeIds(Date.now())[link.mode] !== config.challengeId) config.practice = true;
  return config;
}

function showChallengeLinkCard(link) {
  const text = challengeLinkCardText(link);
  for (const field of Object.keys(CHALLENGE_LINK_CARD_FIELDS)) {
    const element = $('#' + CHALLENGE_LINK_CARD_FIELDS[field]);
    if (element) element.textContent = text[field];
  }
  const practiceNote = $('#challengeLinkPractice');
  if (practiceNote) practiceNote.classList.toggle('hidden', !text.practiceNote);
  showPanel('challengeLinkPanel');
}

function showChallengeLinkNamePanel() {
  showPanel('namePanel');
  const input = $('#nameInput');
  if (input) input.focus();
}

function routeToChallengeLink() {
  if (!pendingChallengeLink) return false;
  if (playerName) showChallengeLinkCard(pendingChallengeLink);
  else showChallengeLinkNamePanel();
  return true;
}

function acceptChallengeLink() {
  const link = pendingChallengeLink;
  if (!link) return;
  pendingChallengeLink = null;
  launchRun(challengeLinkRunConfig(link));
}

function dismissChallengeLink() {
  pendingChallengeLink = null;
  if (ROOM_FROM_URL) showJoinPanel();
  else showMenu();
}
