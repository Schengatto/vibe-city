const RACE_GHOSTS_LIMIT = 12;
const RACE_GHOST_RUNS = 2;

function readRaceBests() {
  const bests = store.get('raceBests', {});
  return bests !== null && typeof bests === 'object' && !Array.isArray(bests) ? bests : {};
}

function raceBestEntry(id) {
  const entry = readRaceBests()[id];
  return entry && Number.isFinite(entry.ms) ? entry : null;
}

function recordRaceBest(id, ms, splits, medal) {
  const bests = readRaceBests();
  const previous = bests[id];
  if (previous && Number.isFinite(previous.ms) && !runBeats('race', ms, previous.ms)) return false;
  bests[id] = { ms, splits, medal, at: Date.now() };
  store.set('raceBests', bests);
  return true;
}

function readRaceGhosts() {
  const ghosts = store.get('raceGhosts', {});
  return ghosts !== null && typeof ghosts === 'object' && !Array.isArray(ghosts) ? ghosts : {};
}

const isRaceGhostRun = run => !!run && typeof run.ghost === 'string' && Number.isFinite(run.ms) && Array.isArray(run.splits);

function storedRaceGhostRuns(id) {
  const entry = readRaceGhosts()[id];
  return entry && Array.isArray(entry.runs) ? entry.runs.filter(isRaceGhostRun) : [];
}

function raceGhostRuns(id) {
  return storedRaceGhostRuns(id)
    .map(run => ({ ms: run.ms, splits: run.splits, samples: ghostDecode(run.ghost) }))
    .filter(run => run.samples && run.samples.length > 0);
}

const raceGhostSavedAt = entry => entry && Number.isFinite(entry.at) ? entry.at : 0;

function trimRaceGhosts(ghosts, limit) {
  return Object.fromEntries(Object.entries(ghosts).sort((first, second) => raceGhostSavedAt(second[1]) - raceGhostSavedAt(first[1])).slice(0, limit));
}

function saveRaceGhostRun(id, run) {
  const ghost = ghostEncode(run.samples);
  if (!ghost) return false;
  const runs = [...storedRaceGhostRuns(id), { ghost, ms: run.ms, splits: run.splits }]
    .sort((first, second) => first.ms - second.ms).slice(0, RACE_GHOST_RUNS);
  if (!runs.some(stored => stored.ghost === ghost)) return false;
  const ghosts = readRaceGhosts();
  ghosts[id] = { runs, at: Date.now() };
  store.set('raceGhosts', trimRaceGhosts(ghosts, RACE_GHOSTS_LIMIT));
  return true;
}
