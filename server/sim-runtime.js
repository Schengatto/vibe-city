'use strict';
// VIBE CITY · server/sim-runtime.js — HEADLESS harness for the simulation (Phase 2).
//
// Runs the SAME simulation as the client (core → city → entities → missions → army →
// gameplay) on Node, without a browser, so the server can own the world (traffic,
// pedestrians, police) and remove the divergence between players.
//
// The game's files are classic <script> tags sharing ONE single global scope: in Node we
// reproduce that by concatenating them into ONE bundle and running it as a SINGLE
// `vm.Script` per room (so one file's top-level const/let stay visible to the others). The
// headless glue (js/sim/server-sim-glue.js) goes last: it supplies the input shims (input.js is
// excluded) and exposes the `__sim` API. Everything presentational or IO-bound
// (render/audio/ui/net) is absent and STUBBED to no-ops on the context's global.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// The sim sources live in ../js during development; the deploy copies them into ./sim (see
// deploy-vps.sh / Dockerfile), so we try ./sim first and then ../js.
const SIM_DIRS = [path.resolve(__dirname, 'sim'), path.resolve(__dirname, '..', 'js')];
const JS_DIR = SIM_DIRS.find(d => fs.existsSync(path.join(d, 'gameplay/gameplay-loop.js')));
if (!JS_DIR) throw new Error('sim-runtime: sorgenti della simulazione non trovati in ' + SIM_DIRS.join(' | '));

// The browser's load order minus input/render/audio/ui/net, plus the glue. i18n.js is needed
// because the sim calls t()/tList() (pedestrian speech bubbles, and messages that locally end
// up in toasts): without it the bundle does not run.
const SIM_FILES = ['core/dmath.js', 'core/core.js', 'runs/mutators.js', 'race/race-maps.js', 'core/i18n.js', 'arena/arena-def.js', 'arena/arena-rules.js', 'arena/arena-city.js', 'arena/arena-check.js', 'world/city-layout.js', 'world/army-base-profile.js', 'world/city-road-graph.js', 'world/city-army-island.js', 'world/city-rail.js', 'world/city-districts.js', 'world/city-district-borders.js', 'world/sp-city/sp-city-macro.js', 'world/sp-city/sp-city-land.js', 'world/sp-city/sp-city-sea-distance.js', 'world/sp-city/sp-city-zones.js', 'world/sp-city/sp-city-lattice.js', 'world/sp-city/sp-city-islet-roads.js', 'world/sp-city/sp-city-graph.js', 'world/sp-city/sp-city-bridges.js', 'world/sp-city/sp-city-bake.js', 'world/sp-city/sp-city-beach.js', 'world/sp-city/sp-city-golf.js', 'world/sp-city/sp-city-themes.js', 'world/sp-city/sp-city-port.js', 'world/sp-city/sp-city-army.js', 'world/sp-city/sp-city-landmarks.js', 'world/sp-city/sp-city-spawn.js', 'world/sp-city/sp-city-gen.js', 'world/city-gen.js', 'world/army-base-layout.js', 'world/city-landmarks.js', 'world/city-buildings.js', 'world/city-road-details.js', 'world/spatial-buckets.js', 'world/spawn-near-buckets.js', 'world/junction-turn.js', 'world/city-collision.js', 'world/kerbside-spawn.js', 'race/race-track.js', 'world/train.js', 'world/vehicle-profiles.js', 'world/island/island-gameplay-seed.js', 'world/building-doors.js', 'world/freight-depots.js', 'world/army-garrison.js', 'world/entities.js', 'core/game-events.js', 'missions/job-ladder.js', 'missions/job-ladder-sim.js', 'missions/freight-cargo.js', 'missions/missions.js', 'missions/patrol-ladder.js', 'missions/patrol-crooks.js', 'missions/patrol-getaway.js', 'missions/patrol-mission.js', 'missions/trucker-job.js', 'missions/trucker-cargo-sim.js', 'world/army.js', 'world/army-guard-paths.js', 'world/army-soldiers.js', 'world/army-hostility.js', 'runs/survival.js', 'gameplay/gameplay-player.js', 'gameplay/gameplay-player-fall.js', 'gameplay/gameplay-driving.js', 'gameplay/gameplay-car-gun.js', 'gameplay/gameplay-garage.js', 'gameplay/gameplay-peds.js', 'gameplay/gameplay-carjack.js', 'gameplay/gameplay-cops-robbers.js', 'gameplay/gameplay-traffic.js', 'gameplay/gameplay-police-cars.js', 'gameplay/gameplay-impact-response.js', 'gameplay/gameplay-oil-slick.js', 'gameplay/gameplay-car-collisions.js', 'gameplay/gameplay-bullets.js', 'gameplay/gameplay-car-damage.js', 'gameplay/gameplay-score.js', 'gameplay/gameplay-survival.js', 'gameplay/gameplay-down.js', 'gameplay/gameplay-population.js', 'gameplay/gameplay-fx.js', 'gameplay/gameplay-pickups.js', 'gameplay/gameplay-car-crates.js', 'gameplay/gameplay-ammo.js', 'gameplay/gameplay-loop.js', 'sim/sim-hash.js', 'net/snapshot-codec.js', 'net/snapshot-delta.js', 'sim/sim-player-carjack.js', 'sim/world-digest.js', 'sim/reported-position-gate.js', 'sim/server-sim-glue.js'];
const BUNDLE = SIM_FILES
  .map(f => `\n//# ${f} ------------------------------------------------------------\n` + fs.readFileSync(path.join(JS_DIR, f), 'utf8'))
  .join('\n');
// Compiled ONCE and reused for every room (amortises the parse).
const SCRIPT = new vm.Script(BUNDLE, { filename: 'vibe-sim-bundle.js' });

const { makeSimStubs } = require(path.join(JS_DIR, 'sim/sim-stubs.js'));

// Creates a room's simulation: isolated context, seed = room code. Returns the __sim API
// exposed by the glue.
function createRoomSim(code, opts = {}) {
  const view = opts.view || 900;                 // fixed simulation radius
  const ctx = makeSimStubs(String(code).toUpperCase(), view, { setTimeout, clearTimeout, setInterval, clearInterval });
  if (opts.arenaJson !== undefined) ctx.ARENA_JSON = opts.arenaJson;
  if (opts.globals) Object.assign(ctx, opts.globals);
  vm.createContext(ctx);
  SCRIPT.runInContext(ctx, { timeout: opts.timeout || 5000 });   // city gen + seedWorld() run here
  if (!ctx.__sim) throw new Error('sim-runtime: la glue non ha esposto __sim');
  return ctx.__sim;
}

const MAX_CATCHUP_MS = 250;

function accumulateSimTime(accumulatorMs, elapsedMs) {
  return accumulatorMs + Math.min(elapsedMs, MAX_CATCHUP_MS);
}

const GAMEPLAY_FILES = SIM_FILES.filter(file => file.startsWith('gameplay/'));

module.exports = { createRoomSim, GAMEPLAY_FILES, accumulateSimTime, MAX_CATCHUP_MS, BUNDLE, SIM_FILES, JS_DIR };
