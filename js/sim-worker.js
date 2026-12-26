(function () {
  // dev-only:begin
  const SIM_SCRIPT_FILES = ['core/dmath.js', 'core/core.js', 'runs/mutators.js', 'race/race-maps.js', 'core/i18n.js', 'arena/arena-def.js', 'arena/arena-rules.js', 'arena/arena-city.js', 'arena/arena-check.js', 'world/city-layout.js', 'world/army-base-profile.js', 'world/city-road-graph.js', 'world/city-army-island.js', 'world/city-rail.js', 'world/city-districts.js', 'world/city-district-borders.js', 'world/sp-city/sp-city-macro.js', 'world/sp-city/sp-city-land.js', 'world/sp-city/sp-city-sea-distance.js', 'world/sp-city/sp-city-zones.js', 'world/sp-city/sp-city-lattice.js', 'world/sp-city/sp-city-islet-roads.js', 'world/sp-city/sp-city-graph.js', 'world/sp-city/sp-city-bridges.js', 'world/sp-city/sp-city-bake.js', 'world/sp-city/sp-city-beach.js', 'world/sp-city/sp-city-golf.js', 'world/sp-city/sp-city-themes.js', 'world/sp-city/sp-city-port.js', 'world/sp-city/sp-city-army.js', 'world/sp-city/sp-city-landmarks.js', 'world/sp-city/sp-city-spawn.js', 'world/sp-city/sp-city-gen.js', 'world/city-gen.js', 'world/army-base-layout.js', 'world/city-landmarks.js', 'world/city-buildings.js', 'world/city-road-details.js', 'world/spatial-buckets.js', 'world/spawn-near-buckets.js', 'world/junction-turn.js', 'world/city-collision.js', 'world/kerbside-spawn.js', 'race/race-track.js', 'world/train.js', 'world/vehicle-profiles.js', 'world/island/island-gameplay-seed.js', 'world/building-doors.js', 'world/freight-depots.js', 'world/army-garrison.js', 'world/entities.js', 'core/game-events.js', 'missions/job-ladder.js', 'missions/job-ladder-sim.js', 'missions/freight-cargo.js', 'missions/missions.js', 'missions/patrol-ladder.js', 'missions/patrol-crooks.js', 'missions/patrol-getaway.js', 'missions/patrol-mission.js', 'missions/trucker-job.js', 'missions/trucker-cargo-sim.js', 'world/army.js', 'world/army-guard-paths.js', 'world/army-soldiers.js', 'world/army-hostility.js', 'runs/survival.js', 'gameplay/gameplay-player.js', 'gameplay/gameplay-player-fall.js', 'gameplay/gameplay-driving.js', 'gameplay/gameplay-car-gun.js', 'gameplay/gameplay-garage.js', 'gameplay/gameplay-peds.js', 'gameplay/gameplay-carjack.js', 'gameplay/gameplay-cops-robbers.js', 'gameplay/gameplay-traffic.js', 'gameplay/gameplay-police-cars.js', 'gameplay/gameplay-impact-response.js', 'gameplay/gameplay-oil-slick.js', 'gameplay/gameplay-car-collisions.js', 'gameplay/gameplay-bullets.js', 'gameplay/gameplay-car-damage.js', 'gameplay/gameplay-score.js', 'gameplay/gameplay-survival.js', 'gameplay/gameplay-down.js', 'gameplay/gameplay-population.js', 'gameplay/gameplay-fx.js', 'gameplay/gameplay-pickups.js', 'gameplay/gameplay-car-crates.js', 'gameplay/gameplay-ammo.js', 'gameplay/gameplay-loop.js', 'sim/sim-hash.js', 'net/snapshot-codec.js', 'net/snapshot-delta.js', 'sim/sim-player-carjack.js', 'sim/world-digest.js', 'sim/reported-position-gate.js', 'sim/server-sim-glue.js'];
  // dev-only:end
  const STEP_MS = 1000 / 60;
  const MAX_CATCHUP_MS = 250;
  const TICK_TIMER_MS = 16;
  const SNAPSHOT_EVERY_TICKS = 2;
  const HOST_STATE_INTERVAL_MS = 500;
  const OPEN_SOCKET_STATE = 1;
  const BINARY_SNAPSHOT_FRAME_BYTE = 0x57;
  const MAX_GUEST_ID_BYTES = 255;
  const MAX_SOCKET_BACKLOG_BYTES = 64 * 1024;
  const MAX_UNANSWERED_GUEST_FRAMES = 200;
  let guestIdEncoder = null;
  const bundled = typeof makeSimStubs === 'function';

  let sim = null;
  let hostId = null;
  let socket = null;
  let tickTimer = null;
  let hostStateTimer = null;
  let accumulatorMs = 0;
  let lastTickAt = 0;
  let tickCount = 0;
  let unansweredGuestFrames = 0;
  const memberIds = new Set();
  const p2pGuestIds = new Set();
  const guestBaselines = new Map();

  function post(message, transfer) { self.postMessage(message, transfer); }

  function accumulateSimTime(currentAccumulatorMs, elapsedMs) {
    return currentAccumulatorMs + Math.min(elapsedMs, MAX_CATCHUP_MS);
  }

  function applySimStubs(roomCode) {
    const stubs = makeSimStubs(roomCode, 900, self);
    for (const key in stubs) if (!(key in self)) self[key] = stubs[key];
    Object.defineProperty(self, 'location', { value: stubs.location, configurable: true, writable: true });
  }

  // dev-only:begin
  function loadSimScripts(roomCode) {
    const scriptBase = self.SIM_BASE_URL || '';
    importScripts(scriptBase + 'sim/sim-stubs.js');
    applySimStubs(roomCode);
    importScripts(...SIM_SCRIPT_FILES.map(file => scriptBase + file));
  }
  // dev-only:end

  function postArenaPreview() {
    // dev-only:begin
    if (!bundled && typeof arenaPreviewPayload !== 'function') loadSimScripts('ARENA0');
    // dev-only:end
    const payload = arenaPreviewPayload();
    post({ type: 'arenaPreview', payload }, [payload.grid.buffer]);
  }

  if (bundled) applySimStubs(self.name);

  function sendToServer(payload) {
    if (socket && socket.readyState === OPEN_SOCKET_STATE) socket.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
  }

  function hostPingReply(message) {
    switch (message.t) {
      case 'hp':
        return Number.isFinite(message.c) ? { t: 'hpo', c: message.c } : null;
      case 'hping': {
        const isGuest = typeof message.from === 'string' && message.from !== hostId && memberIds.has(message.from);
        return isGuest && Number.isFinite(message.c) ? { t: 'hpong', c: message.c, to: message.from } : null;
      }
      default:
        return null;
    }
  }

  function addMember(id, name, shirtIdx) {
    if (memberIds.has(id)) return;
    sim.addPlayer(name, shirtIdx, id);
    memberIds.add(id);
  }

  function startRoom(roster, state) {
    const rowById = new Map((Array.isArray(state) ? state : []).filter(row => row && typeof row.id === 'string').map(row => [row.id, row]));
    for (const entry of roster) {
      if (!entry || typeof entry.id !== 'string' || memberIds.has(entry.id)) continue;
      const row = rowById.get(entry.id);
      if (row) {
        sim.restorePlayer(entry.id, entry.name, entry.shirtIdx, row);
        memberIds.add(entry.id);
      } else addMember(entry.id, entry.name, entry.shirtIdx);
    }
  }

  function guestBaselineFor(id) {
    let baseline = guestBaselines.get(id);
    if (!baseline) {
      baseline = { history: new Map(), ackTick: null };
      guestBaselines.set(id, baseline);
    }
    return baseline;
  }

  function noteSnapshotAck(id, acknowledgedTick) {
    if (id === hostId || !memberIds.has(id)) return;
    guestBaselineFor(id).ackTick = Number.isFinite(acknowledgedTick) ? acknowledgedTick : null;
  }

  function guestWireSnapshot(id, state) {
    const baseline = guestBaselineFor(id);
    const base = baseline.ackTick === null ? undefined : baseline.history.get(baseline.ackTick);
    const wire = (base && snapshotDeltaEncode(base, state)) || state;
    snapshotDeltaRemember(baseline.history, state);
    return wire;
  }

  function postGuestFrame(id, state, fx, ev) {
    const events = ev !== null || fx.length > 0 ? JSON.stringify({ t: 'we', tick: state.tick, ev, fx }) : null;
    const frame = snapshotEncode(guestWireSnapshot(id, state));
    post({ type: 'guestFrame', id, snapshot: frame, events }, [frame.buffer]);
  }

  function sendBinarySnapshot(id, state, fx, ev) {
    if (!socket || socket.readyState !== OPEN_SOCKET_STATE) return;
    if (guestIdEncoder === null) guestIdEncoder = new TextEncoder();
    const idBytes = guestIdEncoder.encode(id);
    if (idBytes.length === 0 || idBytes.length > MAX_GUEST_ID_BYTES) return;
    const frame = snapshotEncode(snapshotDeltaWithEvents(guestWireSnapshot(id, state), fx, ev));
    const message = new Uint8Array(2 + idBytes.length + frame.length);
    message[0] = BINARY_SNAPSHOT_FRAME_BYTE;
    message[1] = idBytes.length;
    message.set(idBytes, 2);
    message.set(frame, 2 + idBytes.length);
    socket.send(message);
    unansweredGuestFrames++;
  }

  function socketBacklogged() {
    return unansweredGuestFrames >= MAX_UNANSWERED_GUEST_FRAMES
      || (socket !== null && socket.bufferedAmount > MAX_SOCKET_BACKLOG_BYTES);
  }

  function sendSnapshots() {
    const scores = sim.scores();
    const skipSocketGuests = socketBacklogged();
    for (const id of memberIds) {
      if (skipSocketGuests && id !== hostId && !p2pGuestIds.has(id)) continue;
      const snapshot = sim.snapshotFor(id);
      if (!snapshot) continue;
      snapshot.sc = scores;
      if (id === hostId) {
        post({ type: 'snapshot', snapshot });
        continue;
      }
      const { state, fx, ev } = snapshotDeltaSplitEvents(snapshot);
      if (p2pGuestIds.has(id)) postGuestFrame(id, state, fx, ev);
      else sendBinarySnapshot(id, state, fx, ev);
    }
    sim.clearFx();
  }

  function failRoom(error) {
    const message = String(error && error.message || error);
    sendToServer({ t: 'hfail', e: message });
    stopRoom();
    post({ type: 'error', message });
  }

  function advanceSimulation() {
    const now = performance.now();
    accumulatorMs = accumulateSimTime(accumulatorMs, now - lastTickAt);
    lastTickAt = now;
    let snapshotDue = false;
    try {
      while (accumulatorMs >= STEP_MS) {
        sim.tick();
        accumulatorMs -= STEP_MS;
        if (++tickCount % SNAPSHOT_EVERY_TICKS === 0) snapshotDue = true;
      }
      if (snapshotDue) sendSnapshots();
    } catch (error) {
      failRoom(error);
    }
  }

  function sendHostState() {
    sendToServer({ t: 'hst', players: sim.exportPlayers(), scores: sim.scores() });
  }

  function beginTicking() {
    accumulatorMs = 0;
    lastTickAt = performance.now();
    tickTimer = setInterval(advanceSimulation, TICK_TIMER_MS);
    hostStateTimer = setInterval(sendHostState, HOST_STATE_INTERVAL_MS);
  }

  function handleServerMessage(message) {
    switch (message.t) {
      case 'hoststart':
        if (tickTimer) return;
        sim.setPolice(message.police !== false);
        startRoom(Array.isArray(message.roster) ? message.roster : [], message.state);
        beginTicking();
        post({ type: 'ready' });
        break;
      case 'i':
        if (sim && typeof message.id === 'string') {
          noteSnapshotAck(message.id, message.sa);
          sim.applyInput(message.id, message);
        }
        break;
      case 'join':
        if (sim && typeof message.id === 'string') addMember(message.id, message.name, message.shirtIdx);
        break;
      case 'leave':
        p2pGuestIds.delete(message.id);
        guestBaselines.delete(message.id);
        if (sim && memberIds.delete(message.id)) sim.removePlayer(message.id);
        break;
      case 'hp':
      case 'hping': {
        const reply = hostPingReply(message);
        if (reply) sendToServer(reply);
        break;
      }
    }
  }

  function setGuestP2P(id, open) {
    if (typeof id !== 'string') return;
    if (open) p2pGuestIds.add(id);
    else p2pGuestIds.delete(id);
  }

  function applyGuestInput(id, input) {
    if (!sim || !input || typeof id !== 'string' || id === hostId || !memberIds.has(id)) return;
    noteSnapshotAck(id, input.sa);
    sim.applyInput(id, input);
  }

  function openHostLink(url, roomCode, token) {
    socket = new WebSocket(url);
    unansweredGuestFrames = 0;
    socket.onopen = () => socket.send(JSON.stringify({ t: 'hostlink', code: roomCode, token }));
    socket.onmessage = event => {
      unansweredGuestFrames = 0;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (!message || typeof message !== 'object') return;
      try { handleServerMessage(message); } catch (error) { failRoom(error); }
    };
    socket.onclose = () => {
      if (!sim) return;
      stopRoom();
      post({ type: 'error', message: 'hostlink closed' });
    };
  }

  function stopRoom() {
    clearInterval(tickTimer);
    clearInterval(hostStateTimer);
    tickTimer = null;
    hostStateTimer = null;
    sim = null;
    memberIds.clear();
    p2pGuestIds.clear();
    guestBaselines.clear();
    if (socket) {
      const closingSocket = socket;
      socket = null;
      closingSocket.onclose = null;
      try { closingSocket.close(); } catch {}
    }
  }

  function start(message) {
    if (sim) return;
    try {
      const roomCode = String(message.code || '').toUpperCase();
      // dev-only:begin
      if (!bundled) loadSimScripts(roomCode);
      // dev-only:end
      sim = __sim;
      hostId = message.hostId;
      openHostLink(message.url, roomCode, message.token);
    } catch (error) {
      sim = null;
      post({ type: 'error', message: String(error && error.message || error) });
    }
  }

  self.onmessage = event => {
    const message = event.data;
    if (!message) return;
    if (message.type === 'start') start(message);
    else if (message.type === 'input') { if (sim && message.input) sim.applyInput(hostId, message.input); }
    else if (message.type === 'p2p') setGuestP2P(message.id, message.open === true);
    else if (message.type === 'guestInput') applyGuestInput(message.id, message.input);
    else if (message.type === 'stop') stopRoom();
    else if (message.type === 'arenaPreview') postArenaPreview();
  };
})();
