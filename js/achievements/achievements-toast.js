const ACH_TOAST_MS = 4000;
const ACH_TOAST_QUEUE_MAX = 3;
const ACH_TOAST_SWAP_MS = 250;
const ACH_TOAST_PLACE_MS = 250;
const ACH_TOAST_GAP_PX = 8;
const ACH_RESULT_CARD = '#runResultPanel:not(.hidden) .result-card';
const ACH_RESULT_HEADLINE = [ACH_RESULT_CARD + ' .r-hero', ACH_RESULT_CARD + ' .r-track:not(.hidden)'];

let achToastBusy = false;
let achToastPlaceTimer = null;

function achCatalogueIndex(id) {
  return ACH_CATALOGUE.findIndex(row => row.id === id);
}

function achAdmitToasts(queue) {
  const admitted = queue
    .filter(id => achCatalogueIndex(id) >= 0)
    .sort((first, second) => achCatalogueIndex(first) - achCatalogueIndex(second))
    .slice(0, ACH_TOAST_QUEUE_MAX);
  queue.splice(0, queue.length, ...admitted);
  return queue;
}

function achTopToastBottom() {
  const element = document.querySelector('#toast.show');
  if (!element) return 0;
  const rect = element.getBoundingClientRect();
  return rect.top < window.innerHeight / 2 ? rect.bottom : 0;
}

function achRectBottom(selector) {
  const element = document.querySelector(selector);
  return element ? element.getBoundingClientRect().bottom : 0;
}

function achResultsToastTop(resultCard) {
  const topAboveCard = resultCard.getBoundingClientRect().top - ACH_TOAST_GAP_PX - achToastElement().offsetHeight;
  if (topAboveCard >= ACH_TOAST_GAP_PX) return topAboveCard;
  return Math.max(0, ...ACH_RESULT_HEADLINE.map(achRectBottom)) + ACH_TOAST_GAP_PX;
}

function achToastTop() {
  const resultCard = document.querySelector(ACH_RESULT_CARD);
  if (resultCard) return achResultsToastTop(resultCard);
  return Math.max(hudBandBottom(), achTopToastBottom()) + ACH_TOAST_GAP_PX;
}

function achToastElement() {
  return document.getElementById('achToast');
}

function achPlaceToast() {
  achToastElement().style.top = achToastTop() + 'px';
}

function achStopToasts() {
  achToastQueue.length = 0;
  achToastBusy = false;
}

function achShowNextToast() {
  const id = achToastQueue.shift();
  if (!id || netActive()) { achStopToasts(); return; }
  const element = achToastElement();
  element.querySelector('.ach-toast-name').textContent = t('ach.' + id + '.name');
  element.querySelector('.ach-toast-desc').textContent = t('ach.' + id + '.desc');
  achPlaceToast();
  element.classList.add('show');
  achToastBusy = true;
  achToastPlaceTimer = setInterval(achPlaceToast, ACH_TOAST_PLACE_MS);
  sfx.coin();
  setTimeout(achFinishToast, ACH_TOAST_MS);
}

function achFinishToast() {
  clearInterval(achToastPlaceTimer);
  achToastElement().classList.remove('show');
  setTimeout(achShowNextToast, ACH_TOAST_SWAP_MS);
}

function achOnUnlock() {
  achAdmitToasts(achToastQueue);
  if (!achToastBusy) achShowNextToast();
}

gameEvents.on('ach:unlock', achOnUnlock);
