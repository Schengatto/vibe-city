import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const jsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
export const readJs = file => fs.readFileSync(path.join(jsDir, file), 'utf8');
export const settle = () => new Promise(resolve => setTimeout(resolve, 30));

export const RANKED_ANSWER = { ok: true, value: 4820, boards: [
  { id: 'shift:taxi:all', rank: 27, best: 4820, improved: true },
  { id: 'shift:taxi:2026-W48', rank: 3, best: 4820, improved: true },
] };
export const jsonResponse = answer => Promise.resolve({ json: () => Promise.resolve(answer) });
export const hangingFetch = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
export const answerByPath = answers => url => jsonResponse(answers[new URL(url).pathname]);
export const submitCalls = calls => calls.filter(call => call.url.endsWith('/runs/submit'));
export const startCalls = calls => calls.filter(call => call.url.endsWith('/runs/start'));
export const okAnswers = { '/runs/start': { ok: true, token: 'tok', startedAt: 1 }, '/runs/submit': RANKED_ANSWER };

function makeStatusElement() {
  const classes = new Set(['hidden']);
  return { textContent: '', classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) } };
}

export function makeRunClientContext(fetchHandler) {
  const calls = [];
  const delays = [];
  const callsAtDelay = [];
  const element = makeStatusElement();
  const verifyElement = makeStatusElement();
  const context = vm.createContext({
    console, AbortController, URLSearchParams, Blob, Response, CompressionStream,
    fetch: (url, init) => { calls.push({ url, body: init.body ? JSON.parse(init.body) : null }); return fetchHandler(url, init); },
    setTimeout: (callback, ms) => { delays.push(ms); callsAtDelay.push(calls.length); setImmediate(callback); return delays.length; },
    clearTimeout: () => {},
    $: selector => ({ '#runBoardStatus': element, '#runResultVerify': verifyElement })[selector] || null,
  });
  vm.runInContext(`
    var matchElapsedFrames = 0;
    var playerName = 'Ada';
    var serverUrlForTest = 'ws://localhost:8787/';
    var netServerUrl = () => serverUrlForTest;
    var serverHttpBase = serverUrl => serverUrl.replace(/^ws/, 'http').replace(/\\/+$/, '');
    var t = (key, params) => (params ? key + ':' + Object.values(params).join(',') : key);
    var nowForTest = 1000;
    var renderWhatNext = () => {};
    var violenceOn = true, policeOn = true;
    Date.now = () => nowForTest;
  `, context);
  for (const file of ['core/game-events.js', 'missions/job-score.js', 'runs/run.js', 'ui/result-screen.js', 'runs/run-log.js', 'challenges/challenge-results.js', 'runs/run-client.js', 'race/replay-codec.js', 'race/replay-pack.js', 'runs/run-verify.js']) vm.runInContext(readJs(file), context, { filename: file });
  return { context, calls, delays, callsAtDelay, element, verifyElement };
}
