'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PURE_DIRS = [path.resolve(__dirname, 'sim'), path.resolve(__dirname, '..', 'js')];
const PURE_FILES = ['missions/job-score.js', 'missions/freight-cargo.js', 'challenges/challenge-def.js', 'race/ghost.js', 'race/race-track.js', 'race/race-maps.js', 'runs/combo.js', 'race/replay-codec.js', 'race/replay-pack.js', 'arena/arena-def.js', 'arena/arena-rules.js', 'runs/survival.js', 'missions/career-rewards.js', 'world/vehicle-profiles.js', 'events/xmas-event.js'];
const PURE_DEPENDENCIES = { 'race/replay-pack.js': ['race/replay-codec.js'], 'arena/arena-rules.js': ['arena/arena-def.js'], 'events/xmas-event.js': ['race/race-track.js', 'world/building-doors.js'] };
const RUN_TIMEOUT_MS = 1000;

const contexts = new Map();

function runPureFile(relPath, context) {
  const filePath = PURE_DIRS.map(dir => path.join(dir, relPath)).find(candidate => fs.existsSync(candidate));
  if (!filePath) throw new Error(`pure script ${relPath} not found in ${PURE_DIRS.join(' | ')}`);
  vm.runInContext(fs.readFileSync(filePath, 'utf8'), context, { filename: relPath, timeout: RUN_TIMEOUT_MS });
}

function contextFor(relPath) {
  if (contexts.has(relPath)) return contexts.get(relPath);
  const context = vm.createContext({});
  for (const file of [...(PURE_DEPENDENCIES[relPath] || []), relPath]) runPureFile(file, context);
  contexts.set(relPath, context);
  return context;
}

function loadPureScript(relPath, names) {
  return vm.runInContext(`({${names.join(', ')}})`, contextFor(relPath), { timeout: RUN_TIMEOUT_MS });
}

module.exports = { loadPureScript, PURE_FILES, PURE_DIRS, PURE_DEPENDENCIES };
