'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { registerValidator, validatorFor } = require('../run-validate');
const { readReplayMode } = require('../replay-mode');
const { REPLAY_RUN_MODES } = require('../replay-stats');
const { withReplay } = require('./replay');

for (const file of fs.readdirSync(__dirname).sort()) {
  if (file !== 'index.js' && file.endsWith('.js')) require(path.join(__dirname, file));
}
for (const mode of REPLAY_RUN_MODES) registerValidator(mode, withReplay(readReplayMode, validatorFor(mode)));
