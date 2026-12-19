const CHALLENGE_JOB_GLYPHS = { taxi: '🚕', pizza: '🍕', ambulance: '🚑', patrol: '🚓', fire: '🚒', trucker: '🚚' };
const CHALLENGE_TOP_COUNT = 3;
const CHALLENGE_NOTE_KEYS = { loading: 'chal.loading', practice: 'chal.offlineNote', stale: 'chal.staleNote' };

function challengePeriodLabel(def) {
  if (def.kind === 'weekly') return t('chal.week', { n: Number(def.id.slice(-2)) });
  const dayStart = new Date(def.endsAt - CHALLENGE_DAY_MS);
  return dayStart.toLocaleDateString(LANG, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function challengeMutatorsText(def) {
  const names = def.mutators.map(mutatorId => (MUTATORS[mutatorId] ? MUTATORS[mutatorId].icon + ' ' : '') + t('mut.' + mutatorId));
  return t(names.length > 1 ? 'chal.mutators' : 'chal.mutator', { list: names.join(' · ') });
}

function challengeRulesText(def) {
  const rules = t('chal.rules', { job: t('shift.job.' + def.job), minutes: def.minutes, city: t('chal.city.' + def.kind) });
  return (CHALLENGE_JOB_GLYPHS[def.job] || '') + ' ' + rules;
}

function challengeCardOf(kind) {
  const list = $('#challengeList');
  return list ? list.querySelector('.chal-card[data-kind="' + kind + '"]') : null;
}

function renderChallengeTop(list, entries) {
  list.textContent = '';
  for (let index = 0; index < CHALLENGE_TOP_COUNT; index++) {
    const entry = entries && entries[index];
    const item = createBoardNode('li', 'chal-top-row');
    item.append(boardRankLabel(index + 1), createBoardNode('span', 'chal-top-name', entry ? String(entry.name) : CHALLENGE_UNRANKED_TEXT),
      createBoardNode('span', 'chal-top-score', entry && Number.isFinite(entry.value) ? formatRunScore(entry.value) : ''));
    list.appendChild(item);
  }
}

function createChallengePlayButton(def, status) {
  const play = createBoardNode('button', 'chal-play btn-gold', t('chal.play.' + def.kind));
  play.type = 'button';
  play.disabled = status === 'stale';
  play.onclick = () => launchRun(challengeRunConfig(def, status === 'practice'));
  return play;
}

function createChallengeCard(def, status) {
  const card = createBoardNode('article', 'chal-card');
  card.dataset.kind = def.kind;
  const head = createBoardNode('header', 'chal-head');
  head.append(createBoardNode('span', 'chal-kind', t('chal.kind.' + def.kind) + ' · ' + challengePeriodLabel(def)), createBoardNode('span', 'chal-reset'));
  const top = createBoardNode('ol', 'chal-top');
  top.classList.toggle('hidden', status !== 'online');
  renderChallengeTop(top, null);
  card.append(head, createBoardNode('p', 'chal-rules', challengeRulesText(def)), createBoardNode('p', 'chal-muts', challengeMutatorsText(def)),
    createBoardNode('p', 'chal-me', challengeStandingText(null, challengeLocalBest(def.id))), top, createChallengePlayButton(def, status));
  return card;
}

function createUnavailableChallengeCard(kind) {
  const card = createBoardNode('article', 'chal-card');
  card.dataset.kind = kind;
  card.append(createBoardNode('span', 'chal-kind', t('chal.kind.' + kind)), createBoardNode('p', 'chal-muts', t('chal.unavailable')));
  return card;
}

function renderChallengeNote(status) {
  const note = $('#challengeNote'); if (!note) return;
  const noteKey = CHALLENGE_NOTE_KEYS[status];
  note.classList.toggle('hidden', !noteKey);
  $('#challengeNoteText').textContent = noteKey ? t(noteKey) : '';
  $('#challengeReload').classList.toggle('hidden', status !== 'stale');
}

function renderChallengeLoading() {
  const list = $('#challengeList'); if (list) list.textContent = '';
  renderChallengeNote('loading');
}

function renderChallengePanel(model) {
  const list = $('#challengeList'); if (!list) return;
  list.textContent = '';
  for (const kind of CHALLENGE_PANEL_KINDS) {
    const def = model.defs[kind];
    list.appendChild(def ? createChallengeCard(def, model.status) : createUnavailableChallengeCard(kind));
  }
  renderChallengeNote(model.status);
}

function renderChallengeStanding(kind, def, boardAnswer) {
  const card = challengeCardOf(kind); if (!card) return;
  card.querySelector('.chal-me').textContent = challengeStandingText(boardAnswer, challengeLocalBest(def.id));
  renderChallengeTop(card.querySelector('.chal-top'), boardAnswer ? boardAnswer.entries : null);
}

function setChallengeCountdown(kind, ms) {
  const card = challengeCardOf(kind);
  const label = card && card.querySelector('.chal-reset');
  if (label) label.textContent = t('chal.resetsIn', { time: formatChallengeCountdown(ms) });
}
