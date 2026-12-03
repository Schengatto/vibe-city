const NET_STATS_SMOOTHING = 0.2;
const NET_STATS_WINDOW_MS = 5000;
const NET_STATS_HOST_HZ_MIN_SPAN_MS = 1000;
const NET_STATS_PENDING_INPUTS = 64;
const NET_STATS_PING_MS = 1000;
const NET_STATS_OVERLAY_REFRESH_MS = 500;
function createNetStats() {
  return {
    rtt: null, rttLast: null,
    hostRtt: null, hostRttLast: null,
    inputRtt: null, inputRttLast: null, pendingInputs: [],
    snapshotTimes: [], snapshotWindow: null,
    hostHz: null, tickSamples: [],
    interpDelay: INTERP_MS,
    transport: 'WS',
  };
}
function netStatsSmooth(previous, sample) {
  return previous === null ? sample : previous + (sample - previous) * NET_STATS_SMOOTHING;
}
function netStatsOnPong(stats, clientTime, now) {
  if (!Number.isFinite(clientTime) || clientTime > now) return;
  stats.rttLast = now - clientTime;
  stats.rtt = netStatsSmooth(stats.rtt, stats.rttLast);
}
function netStatsOnHostPong(stats, clientTime, now) {
  if (!Number.isFinite(clientTime) || clientTime > now) return;
  stats.hostRttLast = now - clientTime;
  stats.hostRtt = netStatsSmooth(stats.hostRtt, stats.hostRttLast);
}
function netStatsResetHostRtt(stats) {
  stats.hostRtt = null;
  stats.hostRttLast = null;
}
function netStatsOnInputSent(stats, seq, now) {
  stats.pendingInputs.push({ seq, sentAt: now });
  if (stats.pendingInputs.length > NET_STATS_PENDING_INPUTS) stats.pendingInputs.shift();
}
function netStatsOnAck(stats, ack, now) {
  if (!Number.isFinite(ack)) return;
  const pending = stats.pendingInputs;
  let ackedCount = 0;
  while (ackedCount < pending.length && pending[ackedCount].seq <= ack) ackedCount++;
  if (ackedCount === 0) return;
  stats.inputRttLast = now - pending[ackedCount - 1].sentAt;
  stats.inputRtt = netStatsSmooth(stats.inputRtt, stats.inputRttLast);
  pending.splice(0, ackedCount);
}
const NET_PREDICTED_SHOT_TTL_MS = 1000;
function netLagCompMs(stats) {
  if (stats.inputRtt == null) return 0;
  return clamp(Math.round((stats.inputRtt + stats.interpDelay) / 5) * 5, 0, LAG_COMP_MAX_MS);
}
function netPredictedShotPush(queue, now) {
  queue.push(now);
}
function netPredictedShotConsume(queue, now) {
  while (queue.length && queue[0] < now - NET_PREDICTED_SHOT_TTL_MS) queue.shift();
  if (!queue.length) return false;
  queue.shift();
  return true;
}
function netStatsOnTick(stats, tick, now) {
  if (!Number.isFinite(tick)) return;
  const samples = stats.tickSamples;
  if (samples.length && tick < samples[samples.length - 1].tick) samples.length = 0;
  samples.push({ tick, at: now });
  while (samples[0].at < now - NET_STATS_WINDOW_MS) samples.shift();
  const oldest = samples[0], span = now - oldest.at;
  stats.hostHz = span >= NET_STATS_HOST_HZ_MIN_SPAN_MS ? (tick - oldest.tick) * 1000 / span : null;
}
function netStatsSnapshotWindow(times, now) {
  let first = 0;
  while (first < times.length && times[first] < now - NET_STATS_WINDOW_MS) first++;
  const intervalCount = Math.max(0, times.length - first - 1);
  if (times.length === first) return { rate: 0, meanInterval: null, jitter: null, maxGap: null, intervalCount };
  let intervalSum = 0;
  for (let i = first + 1; i < times.length; i++) intervalSum += times[i] - times[i - 1];
  const meanInterval = intervalCount ? intervalSum / intervalCount : null;
  let deviationSum = 0, maxGap = now - times[times.length - 1];
  for (let i = first + 1; i < times.length; i++) {
    const interval = times[i] - times[i - 1];
    deviationSum += Math.abs(interval - meanInterval);
    if (interval > maxGap) maxGap = interval;
  }
  const span = now - times[first];
  return {
    rate: span > 0 ? intervalCount * 1000 / span : 0,
    meanInterval,
    jitter: intervalCount ? deviationSum / intervalCount : null,
    maxGap,
    intervalCount,
  };
}
function netStatsOnSnapshot(stats, snapshot, now) {
  const times = stats.snapshotTimes;
  times.push(now);
  while (times[0] < now - NET_STATS_WINDOW_MS) times.shift();
  stats.snapshotWindow = netStatsSnapshotWindow(times, now);
  netStatsOnAck(stats, snapshot.ack, now);
  netStatsOnTick(stats, snapshot.tick, now);
}
function netStatsLines(stats, interpDelay, now) {
  const snapshotWindow = netStatsSnapshotWindow(stats.snapshotTimes, now);
  const ms = (value, digits = 0) => value === null ? '-' : value.toFixed(digits) + ' ms';
  const withLast = (smoothed, last) => last === null ? ms(smoothed) : ms(smoothed) + ' (last ' + ms(last) + ')';
  return [
    ['transport', stats.transport],
    ['RTT', withLast(stats.rtt, stats.rttLast)],
    ['host RTT', withLast(stats.hostRtt, stats.hostRttLast)],
    ['input RTT', withLast(stats.inputRtt, stats.inputRttLast)],
    ['snap/s', snapshotWindow.rate.toFixed(1)],
    ['interval', ms(snapshotWindow.meanInterval, 1)],
    ['jitter', ms(snapshotWindow.jitter, 1)],
    ['max gap 5s', ms(snapshotWindow.maxGap)],
    ['host Hz', stats.hostHz === null ? '-' : stats.hostHz.toFixed(1)],
    ['interp delay', ms(interpDelay, 1)],
  ].map(([label, value]) => label.padEnd(13) + value).join('\n');
}
net.stats = createNetStats();

let netStatsOverlayOn = new URLSearchParams(location.search).has('netstats');
let netStatsOverlayEl = null;
function netRenderStatsOverlay() {
  const visible = netStatsOverlayOn && netActive() && net.myId !== null;
  if (!visible) { if (netStatsOverlayEl) netStatsOverlayEl.classList.remove('show'); return; }
  if (!netStatsOverlayEl) {
    netStatsOverlayEl = document.createElement('pre');
    netStatsOverlayEl.id = 'netStats';
    document.body.appendChild(netStatsOverlayEl);
  }
  netStatsOverlayEl.textContent = netStatsLines(net.stats, net.stats.interpDelay, performance.now());
  netStatsOverlayEl.classList.add('show');
}
function netSendPing() {
  if (netActive()) netSend({ t: 'ping', c: performance.now() });
}
const NET_HOST_PING_MS = 2000;
function netHostPingRole(netState) {
  if (netState.hostId === null) return 'server';
  return netState.hostId === netState.myId ? 'host' : 'guest';
}
function netSendHostPing() {
  if (!netActive() || netHostPingRole(net) !== 'guest') return;
  const c = performance.now();
  if (!rtcGuestSendHostPing(c)) netSend({ t: 'hping', c });
}
function netPingBadgeView(role, stats, hostLabel) {
  if (role === 'host') return { text: hostLabel, band: 'host' };
  const value = role === 'server' ? stats.rtt : stats.hostRtt;
  if (value === null) return { text: '—', band: 'off' };
  return { text: Math.round(value) + ' ms', band: pingBandClass(value) };
}
function netRefreshPingBadge() {
  const pingEl = document.getElementById('mpPing');
  const valueEl = document.getElementById('mpPingValue');
  if (!netActive() || !pingEl || !valueEl) return;
  const view = netPingBadgeView(netHostPingRole(net), net.stats, t('net.pingHost'));
  pingEl.className = ('ping ' + view.band).trim();
  pingEl.title = t('net.pingTitle');
  valueEl.textContent = view.text;
}
function netHostPingTick() {
  netSendHostPing();
  netRefreshPingBadge();
}
addEventListener('keydown', e => {
  if (e.code !== 'F3') return;
  e.preventDefault();
  netStatsOverlayOn = !netStatsOverlayOn;
  netRenderStatsOverlay();
});
setInterval(netSendPing, NET_STATS_PING_MS);
setInterval(netHostPingTick, NET_HOST_PING_MS);
setInterval(netRenderStatsOverlay, NET_STATS_OVERLAY_REFRESH_MS);
