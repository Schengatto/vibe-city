'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PURE_DIRS = [path.resolve(__dirname, 'sim'), path.resolve(__dirname, '..', 'js')];
const PURE_FILES = ['job-score.js', 'challenge-def.js', 'ghost.js', 'race-track.js', 'combo.js', 'replay-codec.js', 'replay-pack.js', 'arena-def.js', 'arena-rules.js'];
const PURE_DEPENDENCIES = { 'replay-pack.js': ['replay-codec.js'], 'arena-rules.js': ['arena-def.js'] };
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
