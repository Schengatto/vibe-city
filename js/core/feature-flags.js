const FEATURE_META_NAME = 'lc-features';
const SP_EXTRA_MODES_FEATURE = 'spExtraModes';

function parseFeatureList(rawList) {
  return String(rawList || '').split(/[\s,]+/).filter(name => /^[\w-]+$/.test(name));
}

function readPageFeatures() {
  if (typeof document === 'undefined') return [];
  const meta = document.querySelector(`meta[name="${FEATURE_META_NAME}"]`);
  return parseFeatureList(meta ? meta.getAttribute('content') : '');
}

const PAGE_FEATURES = readPageFeatures();

function isFeatureOn(name) { return PAGE_FEATURES.includes(name); }

function spExtraModesOn() { return isFeatureOn(SP_EXTRA_MODES_FEATURE); }

if (typeof module !== 'undefined') module.exports = { FEATURE_META_NAME, SP_EXTRA_MODES_FEATURE, parseFeatureList };
