import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { notifyShutdown, SHUTDOWN_CLOSE_CODE, SHUTDOWN_FLUSH_MS } = require('./shutdown-notice.js');

let failures = 0;
const ok = (cond, msg) => { console.log('  ' + (cond ? 'OK ' : 'FAIL ') + msg); if (!cond) failures++; };

const fakeSocket = (readyState, { failSend = false } = {}) => ({
  readyState, sent: [], closed: null,
  send(data) { if (failSend) throw new Error('broken pipe'); this.sent.push(data); },
  close(code, reason) { this.closed = { code, reason }; },
});

console.log('\n1) every open game socket gets the notice and is closed');
const open = fakeSocket(1), other = fakeSocket(1), closing = fakeSocket(2), broken = fakeSocket(1, { failSend: true });
const hostLink = fakeSocket(1);
const notified = notifyShutdown([open, other, closing, broken], [hostLink]);
ok(notified === 2, `two open sockets were notified (${notified})`);
ok([open, other].every(ws => ws.sent.length === 1 && JSON.parse(ws.sent[0]).t === 'shutdown'), 'the notice is a {t:"shutdown"} message');
ok(closing.sent.length === 0, 'a closing socket gets no notice');
ok([open, other, closing, broken, hostLink].every(ws => ws.closed?.code === SHUTDOWN_CLOSE_CODE), 'every socket is closed with the restart code');
ok(SHUTDOWN_CLOSE_CODE === 1012, 'the close code is 1012 service restart');
ok(hostLink.sent.length === 0, 'host links are closed without a game message');

console.log('\n2) no clients');
ok(notifyShutdown([]) === 0, 'an empty server notifies nobody');

console.log('\n3) server wiring');
const indexSource = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
const shutdownBody = indexSource.slice(indexSource.indexOf('function shutdown('));
ok(shutdownBody.indexOf('ghostStore.flush()') < shutdownBody.indexOf('notifyShutdown(') && shutdownBody.indexOf('notifyShutdown(') < shutdownBody.indexOf('process.exit(0)'), 'shutdown flushes stores, notifies clients, then exits');
const exitSteps = (shutdownBody.match(/setTimeout\(\(\) => \{([^}]*)\}, notified \? SHUTDOWN_FLUSH_MS : 0\)/)?.[1] ?? '').split(';').map(step => step.trim()).filter(Boolean);
ok(exitSteps.at(-1) === 'process.exit(0)' && SHUTDOWN_FLUSH_MS > 0, 'exit waits for the notices to flush');
ok(['boards.flush()', 'replayStats.flush()'].every(step => exitSteps.slice(0, -1).includes(step)), 'boards and replay stats are flushed again before the exit');
ok(/if \(shuttingDown\) return;/.test(shutdownBody), 'a second signal does not run the shutdown twice');

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall shutdown notice checks passed');
