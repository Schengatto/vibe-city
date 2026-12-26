const STORY_PANEL_OWNER = 'story';

let storyPanelKind = null;
let storyPhoneWasBusy = false;

function closeStoryPanel() {
  storyPanelKind = null;
  hidePhoneCallPanel(STORY_PANEL_OWNER);
}

function hideStoryPanel() {
  if (storyPanelKind === 'abandon') return;
  closeStoryPanel();
}

function openStoryPanel(kind, text, actions, typeMs) {
  storyPanelKind = kind;
  showPhoneCallPanel(text, actions, typeMs, STORY_PANEL_OWNER);
}

function storyOfferTitleKey(def) {
  return def.trigger.who ? 'story.who.' + def.trigger.who : `story.${def.key}.title`;
}

function showStoryOffer(def, onAccept, onDecline, withButtons = true) {
  const text = t(`story.${def.key}.offer`);
  const actions = withButtons
    ? { titleKey: storyOfferTitleKey(def), primaryKey: 'phone.accept', secondaryKey: 'phone.decline', primary: onAccept, secondary: onDecline }
    : { titleKey: storyOfferTitleKey(def) };
  openStoryPanel('offer', text, actions, playPhoneVoice(text));
}

function showStorySpeech(who, text) {
  const typeMs = playPhoneVoice(text);
  openStoryPanel('speech', text, { titleKey: 'story.who.' + who }, typeMs);
  return typeMs;
}

function confirmStoryAbandon() {
  closeStoryPanel();
  endStoryMission('abandoned', 'story.fail.abandoned');
}

function showStoryAbandon() {
  const actions = {
    titleKey: `story.${storyMission.def.key}.title`, primaryKey: 'story.abandon.yes', secondaryKey: 'phone.back',
    primary: confirmStoryAbandon, secondary: closeStoryPanel,
  };
  openStoryPanel('abandon', t('story.abandon.ask'), actions, 0);
}

function toggleStoryPhone() {
  if (storyPanelKind === 'abandon' && isPhonePanelOpen()) { closeStoryPanel(); return; }
  if (isStoryActive()) showStoryAbandon();
}

function syncStoryPhoneRing() {
  const busy = isStoryBusy();
  if (busy === storyPhoneWasBusy) return;
  storyPhoneWasBusy = busy;
  stepPhoneRing(busy ? 'decline' : 'missionEnd');
}
