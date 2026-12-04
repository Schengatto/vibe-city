const CHALLENGE_SHARE_COPIED_MS = 1500;
const CHALLENGE_SHARE_LABEL_KEYS = { share: 'shift.share', sendBack: 'ch.sendBack' };

function hasChallengeShareMutators(config) {
  const mutators = config && config.mutators;
  if (!mutators) return false;
  return Array.isArray(mutators) ? mutators.length > 0 : Object.keys(mutators).length > 0;
}

function isShareableChallengeScore(score) {
  return Number.isInteger(score) && score >= 0 && score <= CHALLENGE_LINK_MAX_SCORE;
}

function isShareableChallengeRun(result, config, sender) {
  if (!result.complete || !challengeLinkModes.has(result.mode)) return false;
  if (!isShareableChallengeScore(Math.round(result.score))) return false;
  if (!isChallengeLinkName(sender.name)) return false;
  return !(result.mode === 'shift' && hasChallengeShareMutators(config));
}

function buildResultChallengeShare(result, config, sender) {
  if (!result || !config || !sender || !isShareableChallengeRun(result, config, sender)) return null;
  const score = Math.round(result.score);
  const encoded = encodeChallengeLink({
    mode: result.mode,
    job: config.job,
    roomCode: config.roomCode,
    challengeId: config.challengeId,
    violence: !!sender.violence,
    score,
    from: sender.name,
  });
  const decoded = encoded ? decodeChallengeLink(encoded, sender.nowMs) : null;
  if (!decoded || !decoded.ok) return null;
  return {
    url: challengeLinkUrl(encoded),
    title: t('ch.shareTitle'),
    text: t('ch.shareText', { name: sender.name, score: formatRunScore(score), what: challengeLinkDetails(decoded.link).what }),
  };
}

function resetChallengeLinkField() {
  const field = $('#challengeLinkField');
  if (!field) return;
  field.classList.add('hidden');
  field.value = '';
}

function showChallengeLinkField(url) {
  const field = $('#challengeLinkField');
  if (!field) return;
  field.value = url;
  field.classList.remove('hidden');
  field.focus();
  field.select();
}

function setRunShareLabel(labelKey) {
  const button = $('#runShare');
  button.setAttribute('data-i18n', labelKey);
  button.textContent = t(labelKey);
}

function flashChallengeCopied(labelKey) {
  const button = $('#runShare');
  button.textContent = t('ch.copied');
  setTimeout(() => { button.textContent = t(labelKey); }, CHALLENGE_SHARE_COPIED_MS);
}

function copyChallengeLink(share, labelKey) {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : null;
  if (!clipboard || !clipboard.writeText) return showChallengeLinkField(share.url);
  clipboard.writeText(share.url).then(() => flashChallengeCopied(labelKey), () => showChallengeLinkField(share.url));
}

function shareChallengeLink(share, labelKey) {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return copyChallengeLink(share, labelKey);
  navigator.share({ title: share.title, text: share.text, url: share.url }).catch(error => {
    if (error && error.name === 'AbortError') return;
    copyChallengeLink(share, labelKey);
  });
}

runShareHandler = result => {
  resetChallengeLinkField();
  const share = buildResultChallengeShare(result, runConfig, { name: playerName, violence: violenceOn, nowMs: Date.now() });
  if (!share) return null;
  const labelKey = result.target ? CHALLENGE_SHARE_LABEL_KEYS.sendBack : CHALLENGE_SHARE_LABEL_KEYS.share;
  setRunShareLabel(labelKey);
  return () => shareChallengeLink(share, labelKey);
};
