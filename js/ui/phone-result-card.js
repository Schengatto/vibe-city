const PHONE_RESULT_HIDE_MS = 8000;

let phoneResultHideTimer = 0;

function hidePhoneResult() {
  clearTimeout(phoneResultHideTimer);
  const card = $('#phoneResult'); if (card) card.classList.add('hidden');
}

function phoneResultBestLine(result) {
  if (!result.complete) return '';
  if (result.newBest) return t('phone.result.newBest');
  if (result.bestBefore === null) return '';
  return t('phone.result.best', { score: formatRunScore(result.bestBefore) });
}

function phoneResultJobsLine(result) {
  const done = result.stats.find(row => row.key === 'shift.jobsDone');
  const failed = result.stats.find(row => row.key === 'shift.jobsFailed');
  return t('phone.result.jobs', { done: done.value, failed: failed.value });
}

function showPhoneResult(result) {
  const card = $('#phoneResult'); if (!card) return;
  const medal = result.medal ? RUN_MEDAL_GLYPHS[result.medal] + ' ' : '';
  $('#phoneResultTitle').textContent = t(result.titleKey, { job: t('shift.job.' + result.job) });
  $('#phoneResultScore').textContent = medal + t('phone.result.score', { score: formatRunScore(result.score) });
  $('#phoneResultJobs').textContent = phoneResultJobsLine(result);
  $('#phoneResultBest').textContent = phoneResultBestLine(result);
  card.classList.remove('hidden');
  card.onclick = hidePhoneResult;
  clearTimeout(phoneResultHideTimer);
  phoneResultHideTimer = setTimeout(hidePhoneResult, PHONE_RESULT_HIDE_MS);
}
