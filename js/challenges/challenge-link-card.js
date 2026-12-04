const CHALLENGE_LINK_RULE_KEYS = { shift: 'ch.rulesShift', daily: 'ch.rulesDaily', weekly: 'ch.rulesWeekly' };
const CHALLENGE_LINK_CARD_FIELDS = { who: 'challengeLinkWho', what: 'challengeLinkWhat', rules: 'challengeLinkRules', practiceNote: 'challengeLinkPractice' };

function challengeLinkJobLabel(job) {
  return ((CHALLENGE_JOB_GLYPHS[job] || '') + ' ' + t('shift.job.' + job)).trim();
}

function challengeLinkShiftDetails(link) {
  const params = link.describe.params;
  return {
    what: t(link.describe.titleKey, { job: challengeLinkJobLabel(params.job) }),
    rules: t(CHALLENGE_LINK_RULE_KEYS.shift, {
      minutes: params.minutes,
      violence: t(params.violence ? 'sum.violenceOn' : 'sum.violenceOff'),
    }),
  };
}

function challengeLinkDefinitionDetails(link) {
  const definition = challengeById(link.describe.params.challengeId);
  return {
    what: t(link.describe.titleKey, { job: challengeLinkJobLabel(definition.job), period: challengePeriodLabel(definition) }),
    rules: t(CHALLENGE_LINK_RULE_KEYS[link.mode], { minutes: definition.minutes, mutators: challengeMutatorsText(definition) }),
  };
}

function challengeLinkCardText(link) {
  const details = link.mode === 'shift' ? challengeLinkShiftDetails(link) : challengeLinkDefinitionDetails(link);
  return {
    who: t('ch.from', { name: link.runConfig.target.from }),
    what: t('ch.beat', { score: formatRunScore(link.runConfig.target.score), what: details.what }),
    rules: details.rules,
    practiceNote: link.practice ? t('ch.practiceNote') : '',
  };
}

function challengeLinkRunConfig(link) {
  if (link.mode === 'shift') return Object.assign({}, link.runConfig, { violence: link.payload.k === 1 });
  const config = Object.assign({}, link.runConfig);
  if (link.practice) config.practice = true;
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
