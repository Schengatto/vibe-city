const PHONE_RING_TIMING = { firstMs: 8000, ringMs: 20000, afterEndMs: 120000, afterDeclineMs: 180000 };

const PHONE_RING_IDLE = { phase: 'idle', dueAt: 0, ringEndsAt: 0 };

function phoneRingWaiting(nowMs, delayMs) {
  return { phase: 'waiting', dueAt: nowMs + delayMs, ringEndsAt: 0 };
}

function phoneRingCanStart(state, event, nowMs) {
  return state.phase === 'waiting' && nowMs >= state.dueAt
    && !!event.soloFreePlay && !!event.missionLeft && !event.wanted;
}

function phoneRingOnTick(state, event, nowMs) {
  if (phoneRingCanStart(state, event, nowMs)) {
    return { phase: 'ringing', dueAt: state.dueAt, ringEndsAt: nowMs + PHONE_RING_TIMING.ringMs };
  }
  if (state.phase === 'ringing' && nowMs >= state.ringEndsAt) {
    return phoneRingWaiting(nowMs, PHONE_RING_TIMING.afterDeclineMs);
  }
  return state;
}

function phoneRingOnWantedTick(state, event, nowMs) {
  if (state.phase !== 'ringing' || !event.wanted) return state;
  return phoneRingWaiting(nowMs, 0);
}

function phoneRingStep(state, rawEvent, nowMs) {
  const event = typeof rawEvent === 'string' ? { type: rawEvent } : rawEvent;
  switch (event.type) {
    case 'enter':
      return state.phase === 'idle' ? phoneRingWaiting(nowMs, PHONE_RING_TIMING.firstMs) : state;
    case 'leave':
      return PHONE_RING_IDLE;
    case 'tick':
      return phoneRingOnTick(state, event, nowMs);
    case 'wantedTick':
      return phoneRingOnWantedTick(state, event, nowMs);
    case 'answer':
      return state.phase === 'ringing' ? { phase: 'call', dueAt: state.dueAt, ringEndsAt: 0 } : state;
    case 'accept':
      return state.phase === 'call' ? { phase: 'busy', dueAt: 0, ringEndsAt: 0 } : state;
    case 'decline':
      return state.phase === 'call' || state.phase === 'ringing'
        ? phoneRingWaiting(nowMs, PHONE_RING_TIMING.afterDeclineMs) : state;
    case 'missionEnd':
      return state.phase === 'idle' ? state : phoneRingWaiting(nowMs, PHONE_RING_TIMING.afterEndMs);
    default:
      return state;
  }
}

if (typeof module !== 'undefined') {
  module.exports = { PHONE_RING_TIMING, PHONE_RING_IDLE, phoneRingStep };
}
