'use strict';

const { FEATURE_META_NAME, parseFeatureList } = require('./js/core/feature-flags.js');

function featureListFromEnv(rawList) {
  return parseFeatureList(rawList).join(',');
}

function withFeatureMeta(html, featureList) {
  const featuresMeta = `<meta name="${FEATURE_META_NAME}" content="${featureList}">`;
  const featuresMetaPattern = new RegExp(`<meta name="${FEATURE_META_NAME}" content="[^"]*">`);
  if (featuresMetaPattern.test(html)) return html.replace(featuresMetaPattern, featuresMeta);
  return html.replace('</head>', `  ${featuresMeta}\n</head>`);
}

module.exports = { featureListFromEnv, withFeatureMeta };
