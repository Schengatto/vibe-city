const PHONE_BUTTON_SYNC_MASK = 15;
const PHONE_OFFER_CHECK_MASK = 31;
const PHONE_BADGE_SYNC_MASK = 255;

let phoneRing = PHONE_RING_IDLE;
let phoneRingStopper = null;
let phoneOfferedMission = null;
let phoneLastFrame = 0;
let phonePanelActions = null;
let phonePanelOwner = 'daily';

const phoneNowMs = () => matchElapsedFrames * (1000 / 60);

const isPhoneAvailable = () => started && !netActive() && IS_ISLAND && !ACTIVE_ARENA_ID && !survivalRun;

const isPhoneStoryBusy = () => typeof isStoryBusy === 'function' && isStoryBusy();

const isPhoneSoloFreePlay = () => isPhoneAvailable() && !runConfig && !phoneFetch && !isPhoneStoryBusy();

function phoneOffer() {
  const now = Date.now();
  return nextOfferedMission(phoneMissionsFor(now), readPhoneProgress(phoneDayId(now)));
}

function isPhonePanelOpen() {
  const panel = $('#phoneCall');
  return !!panel && !panel.classList.contains('hidden');
}

function hidePhoneCallPanel(owner = 'daily') {
  if (phonePanelOwner !== owner) return;
  stopPhoneTyping();
  const panel = $('#phoneCall'); if (panel) panel.classList.add('hidden');
  phonePanelActions = null;
  phonePanelOwner = 'daily';
}

function showPhoneCallPanel(text, actions, typeMs, owner = 'daily') {
  typePhoneText($('#phoneCallText'), text, typeMs);
  $('#phoneCallTitle').textContent = t(actions.titleKey || 'phone.caller');
  $('#phoneCallActions').classList.toggle('hidden', !actions.primaryKey);
  if (actions.primaryKey) { $('#phoneCallPrimary').textContent = t(actions.primaryKey); $('#phoneCallSecondary').textContent = t(actions.secondaryKey); }
  phonePanelActions = actions;
  phonePanelOwner = owner;
  $('#phoneCall').classList.remove('hidden');
}

function phoneMissionsLeftToday() {
  const now = Date.now();
  return phoneMissionsLeft(phoneMissionsFor(now), readPhoneProgress(phoneDayId(now)));
}

function syncPhoneBadge() {
  const badge = $('#btnPhoneBadge'); if (!badge) return;
  const left = phoneMissionsLeftToday();
  badge.textContent = String(left);
  badge.classList.toggle('hidden', left === 0);
}

function syncPhoneButton(withBadge) {
  const button = $('#btnPhone'); if (!button) return;
  const usable = isPhoneAvailable() && (!runConfig || isInMatchRun());
  button.classList.toggle('hidden', !usable);
  button.classList.toggle('ringing', phoneRing.phase === 'ringing');
  if (usable && withBadge) syncPhoneBadge();
}

function phoneOfferText(mission) {
  return t('phone.offer', {
    job: t('shift.job.' + mission.job),
    minutes: mission.minutes,
    mutator: t('mut.' + mission.mutators[0]),
  });
}

function stepPhoneRing(event) {
  const previous = phoneRing;
  phoneRing = phoneRingStep(previous, event, phoneNowMs());
  if (previous.phase === phoneRing.phase) return;
  if (previous.phase === 'ringing' && phoneRingStopper) { phoneRingStopper(); phoneRingStopper = null; }
  if (phoneRing.phase === 'ringing') phoneRingStopper = playPhoneRing();
  if (phoneRing.phase !== 'call' && phoneRing.phase !== 'busy') hidePhoneCallPanel();
  syncPhoneButton(true);
}

function resetPhoneCall() {
  if (phoneRingStopper) { phoneRingStopper(); phoneRingStopper = null; }
  phoneRing = PHONE_RING_IDLE;
  phoneOfferedMission = null;
  hidePhoneCallPanel(phonePanelOwner);
  syncPhoneButton(true);
}

function declinePhoneCall(markDeclined) {
  if (markDeclined && phoneOfferedMission) {
    const { day, index } = phoneOfferedMission;
    store.set(PHONE_PROGRESS_KEY, markPhoneDeclined(readPhoneProgress(day), index));
  }
  stepPhoneRing('decline');
  hidePhoneCallPanel();
}

function acceptPhoneCall() {
  if (!phoneOfferedMission || !startPhoneFetch(phoneOfferedMission)) {
    toast(t('phone.noVehicle'));
    declinePhoneCall(false);
    return;
  }
  stepPhoneRing('accept');
  hidePhoneCallPanel();
}

function cancelPhoneMission() {
  if (phoneFetch) cancelPhoneFetch('cancel'); else abortInMatchRun();
  hidePhoneCallPanel();
  toast(t('phone.cancelled'));
}

function showPhoneOffer(typeMs) {
  showPhoneCallPanel(phoneOfferText(phoneOfferedMission), {
    primaryKey: 'phone.accept', secondaryKey: 'phone.decline',
    primary: acceptPhoneCall, secondary: () => declinePhoneCall(true),
  }, typeMs);
}

function showPhoneBusy() {
  showPhoneCallPanel(t(phoneFetch ? 'phone.busy.fetch' : 'phone.busy.run'), {
    primaryKey: 'phone.cancel', secondaryKey: 'phone.back',
    primary: cancelPhoneMission, secondary: hidePhoneCallPanel,
  });
}

function answerPhoneCall() {
  const offer = phoneOffer();
  if (!offer) { stepPhoneRing('decline'); return; }
  phoneOfferedMission = offer;
  stepPhoneRing('answer');
  showPhoneOffer(playPhoneVoice(phoneOfferText(offer)));
}

function togglePhoneCall() {
  if (!started || paused || !isPhoneAvailable()) return;
  if (isPhoneStoryBusy()) { if (typeof toggleStoryPhone === 'function') toggleStoryPhone(); return; }
  if (isPhonePanelOpen()) { hidePhoneCallPanel(); return; }
  if (phoneRing.phase === 'ringing') answerPhoneCall();
  else if (phoneRing.phase === 'call' && phoneOfferedMission) showPhoneOffer();
  else if (phoneRing.phase === 'busy') showPhoneBusy();
  else toast(t('phone.none'));
}

function tickPhoneCall() {
  if (matchElapsedFrames < phoneLastFrame) resetPhoneCall();
  phoneLastFrame = matchElapsedFrames;
  if (!isPhoneAvailable()) {
    if (phoneRing.phase !== 'idle') resetPhoneCall();
    return;
  }
  if (phoneRing.phase === 'idle') stepPhoneRing('enter');
  if (typeof syncStoryPhoneRing === 'function') syncStoryPhoneRing();
  const soloFreePlay = isPhoneSoloFreePlay();
  const offerCheckDue = phoneRing.phase === 'waiting' && phoneNowMs() >= phoneRing.dueAt
    && soloFreePlay && !wanted && (matchElapsedFrames & PHONE_OFFER_CHECK_MASK) === 0;
  stepPhoneRing({ type: 'wantedTick', wanted });
  stepPhoneRing({ type: 'tick', soloFreePlay, missionLeft: offerCheckDue && !!phoneOffer(), wanted });
  if ((matchElapsedFrames & PHONE_BUTTON_SYNC_MASK) === 0) syncPhoneButton((matchElapsedFrames & PHONE_BADGE_SYNC_MASK) === 0);
}

function bindPhoneCallPanel() {
  document.getElementById('phoneCallPrimary').onclick = () => { if (phonePanelActions) phonePanelActions.primary(); };
  document.getElementById('phoneCallSecondary').onclick = () => { if (phonePanelActions) phonePanelActions.secondary(); };
}

bindPhoneCallPanel();
bindBtn('btnPhone', togglePhoneCall);
gameEvents.on('phone:missionEnd', () => { hidePhoneCallPanel(); stepPhoneRing('missionEnd'); });
