import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startReplayCheck, replayInBrowser } from './check-engines-replay.mjs';

const require = createRequire(import.meta.url);
const { chromium, firefox, webkit } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const dmath = require('../js/core/dmath.js');

const dmathSource = fs.readFileSync(path.join(import.meta.dirname, '..', 'js', 'core/dmath.js'), 'utf8');
const testSource = fs.readFileSync(path.join(import.meta.dirname, 'test-dmath.mjs'), 'utf8');
const goldenBody = /const GOLDEN_CASES = \[\r?\n([\s\S]*?)\r?\n\];/.exec(testSource);
if (!goldenBody) throw new Error('GOLDEN_CASES not found in test-dmath.mjs');
const goldenCases = JSON.parse(`[${goldenBody[1]}]`);

const float64Bits = value => { const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, value); return view.getBigUint64(0).toString(16).padStart(16, '0'); };
const nodeBits = goldenCases.map(([name, args]) => float64Bits(dmath[name](...args)));

function browserBits(cases) {
  const bitsOf = value => { const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, value); return view.getBigUint64(0).toString(16).padStart(16, '0'); };
  const functions = { dsin, dcos, datan2, dhypot };
  return cases.map(([name, args]) => bitsOf(functions[name](...args)));
}

let failures = 0;
const replayCheck = await startReplayCheck('replay-taxi');
for (const [engineName, engine] of Object.entries({ chromium, firefox, webkit })) {
  let browser = null;
  try {
    browser = await engine.launch();
    const page = await browser.newPage();
    await page.goto('about:blank');
    await page.addScriptTag({ content: dmathSource });
    const engineBits = await page.evaluate(browserBits, goldenCases);
    const mismatches = goldenCases.filter((goldenCase, index) => engineBits[index] !== goldenCase[2] || engineBits[index] !== nodeBits[index]);
    if (mismatches.length) failures++;
    console.log(`${engineName}: ${mismatches.length ? `FAIL ${JSON.stringify(mismatches)}` : `PASS (${goldenCases.length} cases)`}`);
    const replayVerdict = await replayInBrowser(browser, replayCheck);
    if (!replayVerdict.startsWith('PASS')) failures++;
    console.log(`${engineName} replay: ${replayVerdict}`);
  } catch (error) {
    failures++;
    console.log(`${engineName}: FAIL ${error.message.split('\n')[0]}`);
  } finally {
    if (browser) await browser.close();
  }
}
replayCheck.close();
if (failures) process.exit(1);
