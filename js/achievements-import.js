const ACH_IMPORT_DATE_MAX = 8.64e15;
const ACH_IMPORT_COUNTER_MAX = 1000000;
const ACH_IMPORT_SET_MAX = 16;
const ACH_IMPORT_SET_ITEM_MAX_LENGTH = 16;
const ACH_IMPORT_KEYS = ['v', 'unlocked', 'counters', 'sets'];
const ACH_IMPORT_MAP_KINDS = [['unlocked', null], ['counters', 'counter'], ['sets', 'set']];

function achIsImportObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function achCatalogueKinds() {
  if (typeof ACH_CATALOGUE === 'undefined') return {};
  return Object.fromEntries(ACH_CATALOGUE.map(row => [row.id, row.kind]));
}

function achIsCatalogueId(kinds, id, kind) {
  return Object.prototype.hasOwnProperty.call(kinds, id) && (!kind || kinds[id] === kind);
}

function achKeepCatalogueIds(map, kinds, kind) {
  if (!achIsImportObject(map)) return map;
  return Object.fromEntries(Object.keys(map).filter(id => achIsCatalogueId(kinds, id, kind)).map(id => [id, map[id]]));
}

function achDropUnknownIds(value) {
  if (!achIsImportObject(value)) return value;
  const kinds = achCatalogueKinds();
  const pruned = { ...value };
  for (const [mapKey, kind] of ACH_IMPORT_MAP_KINDS) {
    if (Object.prototype.hasOwnProperty.call(value, mapKey)) pruned[mapKey] = achKeepCatalogueIds(value[mapKey], kinds, kind);
  }
  return pruned;
}

function achIsImportMap(value, kinds, kind, isValidEntry) {
  return achIsImportObject(value)
    && Object.keys(value).every(id => achIsCatalogueId(kinds, id, kind) && isValidEntry(value[id]));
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
  const kinds = achCatalogueKinds();
  return achIsImportObject(value)
    && value.v === 1
    && Object.keys(value).every(key => ACH_IMPORT_KEYS.includes(key))
    && achIsImportMap(value.unlocked, kinds, null, achIsImportDate)
    && achIsImportMap(value.counters, kinds, 'counter', achIsImportCounter)
    && achIsImportMap(value.sets, kinds, 'set', achIsImportSet);
}

function achSanitizeImport(value) {
  const pruned = achDropUnknownIds(value);
  return achIsImportable(pruned) ? pruned : null;
}

if (typeof module !== 'undefined') module.exports = { achIsImportable, achDropUnknownIds, achSanitizeImport };
