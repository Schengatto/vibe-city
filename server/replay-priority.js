'use strict';

const os = require('node:os');

const LOWEST_PRIORITY = 19;
const CURRENT_THREAD = 0;

function lowerWorkerPriority({ platform = process.platform, setPriority = os.setPriority } = {}) {
  if (platform !== 'linux') return false;
  try {
    setPriority(CURRENT_THREAD, LOWEST_PRIORITY);
    return true;
  } catch {
    return false;
  }
}

module.exports = { lowerWorkerPriority };
