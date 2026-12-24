'use strict';

const runs = require('./runs');

const MINUTE_MS = 60_000;
const MAX_TRACKED_IPS = 20_000;
const BUCKET_RATES = {
  start: { perMinute: 20, burst: 6 },
  submit: { perMinute: 10, burst: 4 },
  status: { perMinute: 60, burst: 20 },
  boards: { perMinute: 60, burst: 20 },
  challenges: { perMinute: 30, burst: 10 },
  ghosts: { perMinute: 20, burst: 5 },
  arenas: { perMinute: 60, burst: 20 },
  arenaPublish: { perMinute: 3, burst: 3 },
  arenaDelete: { perMinute: 10, burst: 5 },
  statsEvent: { perMinute: 30, burst: 12 },
  statsSummary: { perMinute: 6, burst: 3 },
};
const GLOBAL_BUCKET_RATES = { submit: { perMinute: 600, burst: 600 }, arenaPublish: { perMinute: 0.5, burst: 30 } };
const OWNER_PUBLISH_RATE = { perMinute: 5 / 60, burst: 5 };
const MAPPED_IPV4_PATTERN = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;
const IPV6_GROUPS = 8;
const IPV6_PREFIX_GROUPS = 4;
const IPV6_OWNER_PREFIX_GROUPS = 3;

const trackedIps = new Map();
const globalBuckets = {};
const ownerPublishBuckets = new Map();

function hashIp(ip) { return runs.keyedHash(ip).slice(0, 12); }

function refillBucket(bucket, rate, now) {
  bucket.tokens = Math.min(rate.burst, bucket.tokens + ((now - bucket.at) * rate.perMinute) / MINUTE_MS);
  bucket.at = now;
}
function secondsUntilToken(bucket, rate) {
  return bucket.tokens >= 1 ? 0 : Math.max(1, Math.ceil(((1 - bucket.tokens) * MINUTE_MS) / rate.perMinute / 1000));
}
function takeToken(bucket, rate, now) {
  refillBucket(bucket, rate, now);
  const wait = secondsUntilToken(bucket, rate);
  if (!wait) bucket.tokens -= 1;
  return wait;
}
function bucketIn(owner, bucketName, rate, now) {
  return owner[bucketName] || (owner[bucketName] = { tokens: rate.burst, at: now });
}
function rateLimitKey(ip, prefixGroups = IPV6_PREFIX_GROUPS) {
  const mapped = MAPPED_IPV4_PATTERN.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('%')[0].split('::');
  const headGroups = head ? head.split(':') : [];
  const tailGroups = tail ? tail.split(':') : [];
  const missingGroups = tail === undefined ? 0 : Math.max(0, IPV6_GROUPS - headGroups.length - tailGroups.length);
  return [...headGroups, ...Array(missingGroups).fill('0'), ...tailGroups]
    .slice(0, prefixGroups).map(group => (Number.parseInt(group, 16) || 0).toString(16)).join(':');
}
function arenaOwnerKey(ip) {
  return hashIp(rateLimitKey(ip, IPV6_OWNER_PREFIX_GROUPS));
}
function bucketsOfIp(address, now) {
  const ip = rateLimitKey(address);
  const tracked = trackedIps.get(ip) || { seenAt: now, buckets: {} };
  trackedIps.delete(ip);
  tracked.seenAt = now;
  trackedIps.set(ip, tracked);
  if (trackedIps.size > MAX_TRACKED_IPS) trackedIps.delete(trackedIps.keys().next().value);
  return tracked.buckets;
}
function globalRetryAfterSeconds(bucketName, now) {
  const rate = GLOBAL_BUCKET_RATES[bucketName];
  if (!rate) return 0;
  const bucket = bucketIn(globalBuckets, bucketName, rate, now);
  refillBucket(bucket, rate, now);
  return secondsUntilToken(bucket, rate);
}
function retryAfterSeconds(ip, bucketName, now) {
  const rate = BUCKET_RATES[bucketName];
  if (!rate) return 0;
  return globalRetryAfterSeconds(bucketName, now) || takeToken(bucketIn(bucketsOfIp(ip, now), bucketName, rate, now), rate, now);
}
function chargeGlobalBucket(bucketName, now) {
  const rate = GLOBAL_BUCKET_RATES[bucketName];
  const bucket = bucketIn(globalBuckets, bucketName, rate, now);
  refillBucket(bucket, rate, now);
  bucket.tokens = Math.max(0, bucket.tokens - 1);
}
function ownerPublishWait(ownerKey, now) {
  const bucket = ownerPublishBuckets.get(ownerKey);
  if (!bucket) return 0;
  refillBucket(bucket, OWNER_PUBLISH_RATE, now);
  return secondsUntilToken(bucket, OWNER_PUBLISH_RATE);
}
function chargeOwnerPublish(ownerKey, now) {
  const bucket = ownerPublishBuckets.get(ownerKey) || { tokens: OWNER_PUBLISH_RATE.burst, at: now };
  ownerPublishBuckets.delete(ownerKey);
  refillBucket(bucket, OWNER_PUBLISH_RATE, now);
  bucket.tokens = Math.max(0, bucket.tokens - 1);
  ownerPublishBuckets.set(ownerKey, bucket);
  if (ownerPublishBuckets.size > MAX_TRACKED_IPS) ownerPublishBuckets.delete(ownerPublishBuckets.keys().next().value);
}
function pruneIdleBuckets(now = Date.now()) {
  for (const [ip, tracked] of trackedIps) {
    if (now - tracked.seenAt < MINUTE_MS) break;
    trackedIps.delete(ip);
  }
}
function resetRateLimits() {
  trackedIps.clear();
  ownerPublishBuckets.clear();
  for (const bucketName of Object.keys(globalBuckets)) delete globalBuckets[bucketName];
}

module.exports = {
  hashIp, rateLimitKey, arenaOwnerKey, IPV6_OWNER_PREFIX_GROUPS, retryAfterSeconds, globalRetryAfterSeconds, chargeGlobalBucket, ownerPublishWait, chargeOwnerPublish, pruneIdleBuckets, resetRateLimits,
  MINUTE_MS, MAX_TRACKED_IPS, BUCKET_RATES, GLOBAL_BUCKET_RATES, OWNER_PUBLISH_RATE,
};
