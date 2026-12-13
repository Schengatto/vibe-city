const PHONE_TYPE_INTERVAL_MS = 40;

let phoneTypeTimer = 0;

function stopPhoneTyping() {
  clearInterval(phoneTypeTimer);
  phoneTypeTimer = 0;
}

function typePhoneText(element, text, durationMs) {
  stopPhoneTyping();
  if (!(durationMs > 0)) { element.textContent = text; return; }
  element.textContent = '';
  const startedAt = Date.now();
  phoneTypeTimer = setInterval(() => {
    const visible = Math.min(text.length, Math.ceil(text.length * (Date.now() - startedAt) / durationMs));
    element.textContent = text.slice(0, visible);
    if (visible >= text.length) stopPhoneTyping();
  }, PHONE_TYPE_INTERVAL_MS);
}
