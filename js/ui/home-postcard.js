const HOME_POSTCARD_PHOTOS = { profileBtn: 'profile', playBtn: 'play', mpBtn: 'mp', boardBtn: 'board', settingsBtn: 'settings' };
const HOME_POSTCARD_DEFAULT_BUTTON_ID = 'playBtn';
let homePostcardPhotosPreloaded = false;

function homePostcardPhotoUrl(buttonId) {
  const photoName = HOME_POSTCARD_PHOTOS[buttonId];
  return photoName ? `icons/menu-photo-${photoName}.png` : null;
}

function homePostcardText(button) {
  const caption = button.querySelector('.big-t');
  const description = button.querySelector('.big-s, .pc-xp');
  return {
    caption: caption ? caption.textContent.trim() : '',
    description: description ? description.textContent.trim() : '',
  };
}

function developHomePostcardPhoto(photo, photoUrl) {
  if (photo.dataset.photo === photoUrl) return;
  photo.dataset.photo = photoUrl;
  photo.style.backgroundImage = `url('${photoUrl}')`;
  photo.classList.remove('develop');
  void photo.offsetWidth;
  photo.classList.add('develop');
}

function showHomePostcard(button) {
  const photoUrl = button ? homePostcardPhotoUrl(button.id) : null;
  const photo = document.getElementById('homePostcardPhoto');
  if (!photoUrl || !photo) return;
  const text = homePostcardText(button);
  document.getElementById('homePostcardCaption').textContent = text.caption;
  document.getElementById('homePostcardDesc').textContent = text.description;
  developHomePostcardPhoto(photo, photoUrl);
}

function preloadHomePostcardPhotos() {
  if (homePostcardPhotosPreloaded) return;
  homePostcardPhotosPreloaded = true;
  Object.keys(HOME_POSTCARD_PHOTOS).forEach(buttonId => { new Image().src = homePostcardPhotoUrl(buttonId); });
}

function refreshOpenHomePostcard() {
  const homePanel = document.getElementById('menuPanel');
  if (!homePanel || homePanel.classList.contains('hidden')) return;
  preloadHomePostcardPhotos();
  const selectedButton = homePanel.querySelector('.is-selected');
  const hasPhoto = selectedButton && homePostcardPhotoUrl(selectedButton.id);
  showHomePostcard(hasPhoto ? selectedButton : document.getElementById(HOME_POSTCARD_DEFAULT_BUTTON_ID));
}

function watchHomePanel() {
  const homePanel = document.getElementById('menuPanel');
  if (!homePanel) return;
  new MutationObserver(refreshOpenHomePostcard).observe(homePanel, { attributes: true, attributeFilter: ['class'] });
}

document.addEventListener('menu:select', event => showHomePostcard(event.detail));
watchHomePanel();
refreshOpenHomePostcard();
