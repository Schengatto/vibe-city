const RACE_WORLD_TIMEOUT_MS = 5000;
const RACE_WORLD_GHOSTS = 2;
const RACE_LOG_VERSION = 1;

function raceRunLog(state) {
  if (!state || !Array.isArray(state.splits) || !state.splits.length) return null;
  const ghost = ghostEncode(state.recording);
  if (!ghost) return null;
  return { v: RACE_LOG_VERSION, frames: state.splits[state.splits.length - 1], splits: state.splits.slice(), ghost };
}

function isWorldGhostEntry(entry) {
  return !!entry && typeof entry.name === 'string' && Number.isFinite(entry.ms) && typeof entry.ghost === 'string'
    && Array.isArray(entry.splits) && entry.splits.length > 0 && entry.splits.every(Number.isFinite);
}

function decodeWorldGhosts(answer) {
  if (!answer || answer.ok !== true || !Array.isArray(answer.ghosts)) return [];
  return answer.ghosts.filter(isWorldGhostEntry).slice(0, RACE_WORLD_GHOSTS)
    .map(entry => ({ name: entry.name, ms: entry.ms, splits: entry.splits, samples: ghostDecode(entry.ghost) }))
    .filter(run => run.samples !== null);
}

async function fetchWorldGhosts(id) {
  let timer = null;
  try {
    const base = runApiBase();
    if (!base) return [];
    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), RACE_WORLD_TIMEOUT_MS);
    const response = await fetch(base + '/ghosts?' + new URLSearchParams({ id }), { signal: controller.signal });
    return decodeWorldGhosts(await response.json());
  } catch {
    return [];
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function loadWorldRaceGhosts(state, id) {
  const runs = await fetchWorldGhosts(id);
  if (raceState !== state || state.phase === 'done' || !runs.length) return;
  state.ghosts = makeRaceGhosts(runs, state.car);
}

if (typeof module !== 'undefined') module.exports = { raceRunLog, decodeWorldGhosts, fetchWorldGhosts, loadWorldRaceGhosts };
