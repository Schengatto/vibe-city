function setMenuMoreOpen(open) {
  const moreButton = $('#moreBtn');
  const moreGroup = $('#menuMore');
  if (!moreButton || !moreGroup) return;
  moreGroup.classList.toggle('hidden', !open);
  moreButton.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function toggleMenuMore() {
  const moreButton = $('#moreBtn');
  setMenuMoreOpen(moreButton.getAttribute('aria-expanded') !== 'true');
}
onClick('moreBtn', toggleMenuMore);
