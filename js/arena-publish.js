const ARENA_PUBLISH_TIMEOUT_MS = 8000;
const ARENA_PUBLISH_TOKENS_KEY = 'arenaTokens';

let arenaPublishInFlight = null;

function arenaPublishSaveToken(id, token) {
  try {
    const known = store.get(ARENA_PUBLISH_TOKENS_KEY, {});
    const previous = known && typeof known === 'object' && !Array.isArray(known) ? known : {};
    store.set(ARENA_PUBLISH_TOKENS_KEY, { ...previous, [id]: token });
  } catch {}
}

function arenaPublishErrorCode(answer, status) {
  if (status === 400) return 'bad_request';
  return ARENA_EDITOR_ERROR_CODES.includes(answer.error) ? answer.error : 'server_error';
}

function arenaPublishReadAnswer(answer, status) {
  if (!answer || typeof answer !== 'object') return { ok: false, error: 'server_error' };
  if (answer.ok === true && typeof answer.id === 'string') {
    if (answer.token) arenaPublishSaveToken(answer.id, answer.token);
    return { ok: true, id: answer.id, existing: answer.existing === true };
  }
  const failure = { ok: false, error: arenaPublishErrorCode(answer, status) };
  if (Array.isArray(answer.errors)) failure.errors = answer.errors;
  return failure;
}

async function arenaPublishRequest(def) {
  const base = runApiBase();
  if (!base) return { ok: false, error: 'network' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ARENA_PUBLISH_TIMEOUT_MS);
  try {
    const response = await fetch(base + '/arenas', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: canonicalArenaJson(def), signal: controller.signal,
    });
    const answer = await response.json().catch(() => null);
    return arenaPublishReadAnswer(answer, response.status);
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

function arenaPublishSend(def) {
  if (arenaPublishInFlight) return arenaPublishInFlight;
  arenaPublishInFlight = arenaPublishRequest(def).finally(() => { arenaPublishInFlight = null; });
  return arenaPublishInFlight;
}
