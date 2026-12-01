const ACH_TOAST_MS = 4000;
const ACH_TOAST_QUEUE_MAX = 3;
const ACH_TOAST_SWAP_MS = 250;
const ACH_TOAST_PLACE_MS = 250;
const ACH_TOAST_GAP_PX = 8;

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

function achToastTop() {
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
