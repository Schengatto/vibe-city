const ACH_IMPORT_MAP_MAX = 100;
const ACH_IMPORT_ID_PATTERN = /^[a-zA-Z0-9]{1,32}$/;
const ACH_IMPORT_COUNTER_MAX = 1000000;
const ACH_IMPORT_SET_MAX = 16;
const ACH_IMPORT_SET_ITEM_MAX_LENGTH = 16;
const ACH_IMPORT_KEYS = ['v', 'unlocked', 'counters', 'sets'];

function achIsImportObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function achIsImportMap(value, isValidEntry) {
  if (!achIsImportObject(value)) return false;
  const ids = Object.keys(value);
  return ids.length <= ACH_IMPORT_MAP_MAX && ids.every(id => ACH_IMPORT_ID_PATTERN.test(id) && isValidEntry(value[id]));
}

function achIsImportCounter(value) {
  return Number.isInteger(value) && value >= 0 && value <= ACH_IMPORT_COUNTER_MAX;
}

function achIsImportSet(value) {
  return Array.isArray(value)
    && value.length <= ACH_IMPORT_SET_MAX
    && value.every(item => typeof item === 'string' && item.length <= ACH_IMPORT_SET_ITEM_MAX_LENGTH);
}

function achIsImportable(value) {
  return achIsImportObject(value)
    && value.v === 1
    && Object.keys(value).every(key => ACH_IMPORT_KEYS.includes(key))
    && achIsImportMap(value.unlocked, Number.isFinite)
    && achIsImportMap(value.counters, achIsImportCounter)
    && achIsImportMap(value.sets, achIsImportSet);
}

if (typeof module !== 'undefined') module.exports = { achIsImportable };
