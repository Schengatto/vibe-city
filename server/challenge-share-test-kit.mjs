import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

export const NOW_MS = Date.UTC(2026, 11, 4, 12);
export const ORIGIN = 'https://vibecity.schengatto.com';
export const shareSource = readSource('challenges/challenge-share.js');
export const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const runSource = readSource('runs/run.js');
const survivalRunSource = readSource('runs/survival-run.js');
export const survivalRunGlobalsSource = [
  extractTopLevel(readSource('ui/ui-host.js'), 'makeSizedRoomCode'),
  extractTopLevel(survivalRunSource, 'survivalRunConfig'),
  extractTopLevel(survivalRunSource, 'formatSurvivalTime'),
  extractTopLevel(runSource, 'runModes'),
  extractTopLevel(runSource, 'runModeOf'),
  extractTopLevel(runSource, 'formatRunValue'),
  'runModes.survival = { formatScore: formatSurvivalTime };',
].join('\n');

export function createTestReporter() {
  const counts = { pass: 0, fail: 0 };
  const ok = (cond, msg) => { if (cond) { counts.pass++; console.log('  OK ', msg); } else { counts.fail++; console.log('  XX FAIL:', msg); } };
  const finish = () => { console.log(`
${counts.pass} passed, ${counts.fail} failed`); process.exit(counts.fail ? 1 : 0); };
  return { ok, finish };
}

export function loadShare() {
  const context = vm.createContext({ TextEncoder, TextDecoder, btoa, atob, Uint8Array });
  vm.runInContext(readSource('core/import-validators.js'), context);
  vm.runInContext(readSource('core/storage-move.js'), context);
  vm.runInContext(`${extractTopLevel(readSource('missions/shift.js'), 'SHIFT_JOBS')}\n${extractTopLevel(readSource('missions/job-score.js'), 'SHIFT_MINUTES')}`, context);
  vm.runInContext(readSource('runs/mutators.js'), context);
  vm.runInContext(readSource('core/i18n.js'), context);
  vm.runInContext(readSource('challenges/challenge-def.js'), context);
  vm.runInContext(readSource('challenges/challenge-link.js'), context);
  vm.runInContext(`${extractTopLevel(runSource, 'RUN_THOUSANDS_SEPARATORS')}\n${extractTopLevel(runSource, 'formatRunScore')}`, context);
  vm.runInContext(survivalRunGlobalsSource, context);
  vm.runInContext(readSource('challenges/challenge-cards.js'), context);
  vm.runInContext(extractTopLevel(readSource('challenges/challenge-panel.js'), 'challengeRunConfig'), context);
  vm.runInContext(extractTopLevel(readSource('ui/public-games.js'), 'publicGameSizeKey'), context);
  vm.runInContext(`
    var pendingChallengeLink = null;
    var ROOM_FROM_URL = null;
    var playerName = 'Ada';
    var violenceOn = true;
    var runConfig = null;
    var runShareHandler = null;
    var elements = {};
    var timers = [];
    var setTimeout = (callback, ms) => timers.push({ callback, ms });
    var makeElement = () => ({ textContent: '', value: '', attributes: {}, hiddenClass: true, focused: false, selected: false,
      classList: { add(name) { if (name === 'hidden') this.owner.hiddenClass = true; }, remove(name) { if (name === 'hidden') this.owner.hiddenClass = false; } },
      setAttribute(name, value) { this.attributes[name] = value; }, focus() { this.focused = true; }, select() { this.selected = true; } });
    for (const id of ['runShare', 'challengeLinkField']) { elements['#' + id] = makeElement(); elements['#' + id].classList.owner = elements['#' + id]; }
    var $ = selector => elements[selector] || null;
    var navigator = {};
  `, context);
  vm.runInContext(readSource('challenges/challenge-link-card.js'), context, { filename: 'challenges/challenge-link-card.js' });
  vm.runInContext(shareSource, context, { filename: 'challenges/challenge-share.js' });
  return context;
}

export function createShareHarness() {
  const context = loadShare();
  const evaluate = source => JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context));
  const run = source => vm.runInContext(source, context);
  run("LANG = 'en'");
  const decodePayload = url => JSON.parse(Buffer.from(url.split('#ch=')[1], 'base64url').toString('utf8'));
  const buildShare = (result, config, sender) => evaluate(`buildResultChallengeShare(${JSON.stringify(result)}, ${JSON.stringify(config)}, ${JSON.stringify({ nowMs: NOW_MS, violence: true, name: 'Ada', ...sender })})`);
  const shiftResult = { mode: 'shift', complete: true, score: 4210.4 };
  const shiftConfig = { mode: 'shift', job: 'taxi', roomCode: 'GABCDE', mutators: [] };
  return { context, evaluate, run, decodePayload, buildShare, shiftResult, shiftConfig };
}
