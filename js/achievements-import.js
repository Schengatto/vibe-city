const ACH_IMPORT_DATE_MAX = 8.64e15;
const ACH_IMPORT_COUNTER_MAX = 1000000;
const ACH_IMPORT_SET_MAX = 16;
const ACH_IMPORT_SET_ITEM_MAX_LENGTH = 16;
const ACH_IMPORT_KEYS = ['v', 'unlocked', 'counters', 'sets'];

function achIsImportObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function achIsCatalogueId(id, kind) {
  return typeof ACH_CATALOGUE !== 'undefined' && ACH_CATALOGUE.some(row => row.id === id && (!kind || row.kind === kind));
}

function achIsImportMap(value, kind, isValidEntry) {
  return achIsImportObject(value)
    && Object.keys(value).every(id => achIsCatalogueId(id, kind) && isValidEntry(value[id]));
}

function achIsImportDate(value) {
  return Number.isInteger(value) && value >= 0 && value <= ACH_IMPORT_DATE_MAX;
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
    && achIsImportMap(value.unlocked, null, achIsImportDate)
    && achIsImportMap(value.counters, 'counter', achIsImportCounter)
    && achIsImportMap(value.sets, 'set', achIsImportSet);
}

if (typeof module !== 'undefined') module.exports = { achIsImportable };
