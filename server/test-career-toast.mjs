import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import { makeChecker, plain, source, buildContext } from './career-goals-kit.mjs';

const { JS_DIR } = runtime;
const { ok, finish } = makeChecker();

const toastContext = buildContext(['ui/career-toast.js'], `
  var shown = [];
  var element = { textContent: '', classList: { add() { shown.push(element.textContent); }, remove() { shown.push('hidden'); } } };
  var document = { getElementById: id => id === 'careerToast' ? element : null };
`);
ok(!('$' in toastContext), 'toast queue runs without the ui-hud $ helper, which loads after career-look.js');
const toastRun = expression => plain(vm.runInContext(expression, toastContext));
vm.runInContext("careerToastQueue.push('one'); careerToastQueue.push('two'); careerToastQueue.push('');", toastContext);
ok(JSON.stringify(toastRun('shown')) === '["one"]' && toastContext.timers.length === 1 && toastContext.timers[0].ms === 2500, 'toast queue shows one toast at a time for about 2.5 s');
toastContext.timers.shift().fn();
ok(JSON.stringify(toastRun('shown')) === '["one","hidden"]', 'toast queue hides the current toast before the next');
toastContext.timers.shift().fn();
ok(JSON.stringify(toastRun('shown')) === '["one","hidden","two"]', 'toast queue shows the next toast after the gap');
toastContext.timers.shift().fn();
toastContext.timers.shift().fn();
ok(toastRun('careerToastQueue.busy') === false && toastRun('careerToastQueue.pending.length') === 0, 'toast queue goes idle when empty');
vm.runInContext("careerToastQueue.push('three')", toastContext);
ok(toastRun('shown').pop() === 'three', 'toast queue restarts after going idle');

const noElement = buildContext(['ui/career-toast.js'], 'var document = { getElementById: () => null };');
let missingThrew = false;
try { vm.runInContext("careerToastQueue.push('x')", noElement); } catch { missingThrew = true; }
ok(!missingThrew && noElement.timers.length === 0, 'toast queue tolerates a missing element');

const indexHtml = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
const scriptAt = file => indexHtml.indexOf(`<script src="js/${file}"></script>`);
ok(/career-record-run\.js[^\n]*\n\s*<script src="js\/ui\/career-toast\.js"><\/script>\s*<script src="js\/missions\/career-goals-run\.js"><\/script>/.test(indexHtml), 'index.html loads the toast and the goal glue right after the record glue');
const pureGoalFiles = ['missions/career-record.js', 'missions/career-goals-pool.js', 'missions/career-goals.js', 'missions/career-streak.js'];
ok(pureGoalFiles.every((file, index) => scriptAt(file) > 0 && (index === 0 || scriptAt(pureGoalFiles[index - 1]) < scriptAt(file)) && scriptAt(file) < scriptAt('missions/career-record-run.js')), 'index.html loads the pure goal modules in dependency order before the record glue');
ok(indexHtml.includes('id="careerToast"') && indexHtml.includes('#careerToast.show'), 'index.html has the career toast element and CSS');
const { REPLAY_FILES } = (await import('node:module')).createRequire(import.meta.url)('./replay-runtime.js');
ok(REPLAY_FILES.length > 0 && !REPLAY_FILES.some(file => /career/i.test(file)), 'headless replay bundle does not include career files');
for (const file of ['career-goals-pool.js', 'career-goals.js', 'career-goals-run.js']) {
  ok(source('missions/' + file).split('\n').length <= 181 && !/\/\/|\/\*/.test(source('missions/' + file)), `${file} stays within 180 lines without comments`);
}
ok(source('ui/career-toast.js').split('\n').length <= 181 && !/\/\/|\/\*/.test(source('ui/career-toast.js')), 'career-toast.js stays within 180 lines without comments');

finish();
