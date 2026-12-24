const STORY_CARD_HIDE_MS = 6000;

let storyCardHideTimer = 0;

function hideStoryCard() {
  clearTimeout(storyCardHideTimer);
  const card = $('#storyCard'); if (card) card.classList.add('hidden');
}

function storyCardDetail({ passed, reasonKey, reward }) {
  if (!passed) return reasonKey ? t(reasonKey) : '';
  return reward > 0 ? t('story.card.reward', { reward }) : '';
}

function showStoryCard(result) {
  const card = $('#storyCard'); if (!card) return;
  const { passed, titleKey, done, actComplete, act } = result;
  $('#storyCardTitle').textContent = t(titleKey);
  $('#storyCardResult').textContent = t(passed ? 'story.card.passed' : 'story.card.failed');
  $('#storyCardDetail').textContent = storyCardDetail(result);
  $('#storyCardProgress').textContent = passed ? t('story.card.progress', { done, total: STORY_TOTAL }) : '';
  $('#storyCardAct').textContent = passed && actComplete ? t('story.card.act', { act }) : '';
  card.classList.toggle('failed', !passed);
  card.classList.remove('hidden');
  card.onclick = hideStoryCard;
  clearTimeout(storyCardHideTimer);
  storyCardHideTimer = setTimeout(hideStoryCard, STORY_CARD_HIDE_MS);
}

gameEvents.on('story:end', ({ def, outcome, reasonKey, reward, done, actComplete }) => {
  showStoryCard({ passed: outcome === 'passed', titleKey: `story.${def.key}.title`, reasonKey, reward, done, actComplete, act: def.act });
});
