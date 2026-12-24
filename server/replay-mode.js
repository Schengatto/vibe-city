'use strict';

const fs = require('node:fs');
const path = require('node:path');

const REPLAY_MODES = Object.freeze(['off', 'shadow', 'enforce']);
const DEFAULT_MODE = 'off';

const validMode = value => (REPLAY_MODES.includes(value) ? value : null);
const resolveOption = option => (typeof option === 'function' ? option() : option);

function statOrNull(file) {
  try {
    return { stat: fs.statSync(file), missing: false };
  } catch (error) {
    return { stat: null, missing: error.code === 'ENOENT' };
  }
}

function createReplayModeReader({ file, environmentMode }) {
  let lastValidFileMode = null;
  let readKey = null;

  function environmentFallback() {
    return validMode(resolveOption(environmentMode)) || DEFAULT_MODE;
  }

  function readFileMode(filePath, stat) {
    const key = stat.mtimeMs + ':' + stat.size;
    if (key === readKey) return;
    try {
      const content = fs.readFileSync(filePath, 'utf8').trim();
      readKey = key;
      lastValidFileMode = validMode(content) || lastValidFileMode;
    } catch {
      readKey = null;
    }
  }

  return function readMode() {
    try {
      const filePath = resolveOption(file);
      const { stat, missing } = statOrNull(filePath);
      if (missing) {
        lastValidFileMode = null;
        readKey = null;
        return environmentFallback();
      }
      if (!stat) {
        readKey = null;
        return lastValidFileMode || environmentFallback();
      }
      readFileMode(filePath, stat);
      return lastValidFileMode || environmentFallback();
    } catch {
      return lastValidFileMode || DEFAULT_MODE;
    }
  };
}

const readReplayMode = createReplayModeReader({
  file: () => process.env.REPLAY_MODE_FILE || path.join(__dirname, 'data', 'replay-mode'),
  environmentMode: () => process.env.REPLAY_MODE,
});

module.exports = { createReplayModeReader, readReplayMode, REPLAY_MODES };
