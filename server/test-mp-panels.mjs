import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readUiSource, readNetSource } from './render-test-kit.mjs';

const rootDir = path.join(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(rootDir, file), 'utf8');
const html = read('index.html');
const uiSource = readUiSource();
const netSource = readNetSource();

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);

const context = vm.createContext({ document: {}, t: key => key });
vm.runInContext(read('js/ui/menu-kit.js'), context);
const { seatStates, joinErrorKey } = context;

console.log('1) seat states');
ok(same(seatStates(1, 4), ['you', 'free', 'free', 'free']), 'host alone: one you seat and three free seats');
ok(same(seatStates(3, 4), ['you', 'taken', 'taken', 'free']), 'two guests: two taken seats and one free seat');
const overfull = seatStates(9, 4);
ok(overfull.length === 4 && !overfull.includes('free'), 'more players than seats: no free seat and no extra seat');
ok(same(seatStates(0, 2), ['you', 'free']), 'zero players still shows the host seat');

const panelMarkup = id => {
  const start = html.indexOf('<div id="' + id + '"');
  return html.slice(start, html.indexOf('\n    </div>', start));
};
const functionBody = (source, name) => {
  const start = source.indexOf('function ' + name + '(');
  return source.slice(start, source.indexOf('\n}', start));
};

console.log('2) invite screen');
const inviteMarkup = panelMarkup('invitePanel');
for (const id of ['inviteBack', 'inviteCode', 'inviteLink', 'inviteCopy', 'inviteShare', 'inviteSeats', 'lobbyCount', 'inviteSummary', 'invitePlay', 'inviteCancel']) {
  ok(inviteMarkup.includes('id="' + id + '"'), 'invite screen has #' + id);
}
ok(/<div id="invitePanel" class="menu-screen hidden">/.test(html), 'invite screen uses the menu kit frame');
ok(/<header class="scr-head">\s*<button id="inviteBack" class="back-arrow"/.test(inviteMarkup), 'the back arrow in the header cancels the game');
ok(/<footer class="setup-foot">[\s\S]*id="inviteSummary"[\s\S]*id="invitePlay" class="btn-gold"/.test(inviteMarkup), 'the footer holds the summary and the gold start button');
const backHandler = /onClick\('inviteBack', (\w+)\)/.exec(uiSource);
const cancelHandler = /onClick\('inviteCancel', (\w+)\)/.exec(uiSource);
ok(backHandler && cancelHandler && backHandler[1] === cancelHandler[1], 'the back arrow and the cancel button share one handler');
ok(/netShutdown\(\);\s*showMenu\(\);/.test(functionBody(uiSource, cancelHandler ? cancelHandler[1] : 'none')), 'cancelling shuts the room down and goes back to the menu');
ok(uiSource.includes("copyInvite($('#inviteCopy span'))") && uiSource.includes("shareInvite($('#inviteShare span'))"), 'the copied feedback replaces the label, not the icon');
ok(netSource.includes("'#' + arenaRoomHash(ROOM_CODE, ACTIVE_ARENA_ID)"), 'the invite link keeps the room and its arena in the hash');

console.log('3) seats follow the lobby count');
const badgeBody = functionBody(netSource, 'netRefreshBadge');
ok(/lc\.textContent = `\$\{net\.players\.size \+ 1\} \/ \$\{net\.maxPlayers\}`/.test(badgeBody), 'netRefreshBadge still updates #lobbyCount');
ok(/lc\.textContent[^\n]*\n\s*renderInviteSeats\(\);/.test(badgeBody), 'the seat grid re-renders where #lobbyCount is updated');
const seatsBody = functionBody(uiSource, 'renderInviteSeats') + functionBody(uiSource, 'buildInviteSeat');
ok(seatsBody.includes('seatStates(net.players.size + 1, net.maxPlayers)'), 'the seats come from seatStates of the lobby count');
ok(!seatsBody.includes('innerHTML'), 'player names never go through innerHTML');
ok(/netStartHost\(_hostIntent\.pass[\s\S]*?\}\);\s*\n\s*renderInviteSeats\(\);/.test(uiSource), 'the seats render as soon as the room is created, before the server answers');
const fillBody = functionBody(uiSource, 'fillHostedRoomPanels');
ok(fillBody.includes('matchSummaryParts(') && fillBody.includes("'#inviteSummary'") && fillBody.includes("'#queueSummary'"), 'the summary of the created room fills both footers');
ok(/typeof navigator\.share === 'function'/.test(fillBody), 'the share button shows only where the native share sheet exists');

console.log('4) queue screen');
const queueMarkup = panelMarkup('queuePanel');
for (const id of ['queueBack', 'queueSub', 'queuePos', 'queuePosLabel', 'queueEta', 'queueWhy', 'queueJoin', 'queueSummary', 'queueCancel']) {
  ok(queueMarkup.includes('id="' + id + '"'), 'queue screen has #' + id);
}
ok(/<div id="queuePanel" class="menu-screen hidden">/.test(html), 'queue screen uses the menu kit frame');
ok(/onClick\('queueCancel', leaveQueue\)/.test(uiSource) && /onClick\('queueBack', leaveQueue\)/.test(uiSource), 'the back arrow and the footer button both leave the queue');
ok(/<footer class="setup-foot">[\s\S]*id="queueCancel"/.test(queueMarkup), 'the footer holds the leave button');
const queueContext = vm.createContext({ elements: {}, t: (key, params) => key + JSON.stringify(params || {}), fmtWait: () => '', netQueueEta: () => 0 });
queueContext.$ = selector => (queueContext.elements[selector] ||= { textContent: '' });
vm.runInContext(functionBody(uiSource, 'updateQueuePanel') + '\n}', queueContext);
const queueWhyFor = max => {
  queueContext.net = { queue: { pos: 1, rooms: max, max } };
  vm.runInContext('updateQueuePanel()', queueContext);
  return queueContext.elements['#queueWhy'].textContent;
};
ok(queueWhyFor(1).startsWith('queue.whyOne'), 'one room at a time uses the singular explanation');
ok(queueWhyFor(3).startsWith('queue.why{'), 'more rooms use the plural explanation');

console.log('4b) host seat label');
const fakeElement = () => ({ dataset: {}, children: [], textContent: '', append(...items) { this.children.push(...items); } });
const seatContext = vm.createContext({ document: { createElement: fakeElement }, makeIcon: () => fakeElement(), t: key => 'T:' + key });
vm.runInContext(functionBody(uiSource, 'buildInviteSeat') + '\n}', seatContext);
const hostSeatName = name => {
  seatContext.playerName = name;
  return vm.runInContext("buildInviteSeat('you')", seatContext).children[1].children[0];
};
const namelessHost = hostSeatName('');
ok(namelessHost.textContent === 'T:board.you' && namelessHost.dataset.i18n === 'board.you', 'a host without a name falls back to the board.you label, relabelled on language switch');
const namedHost = hostSeatName('Ada');
ok(namedHost.textContent === 'Ada' && namedHost.dataset.i18n === undefined, 'a named host shows the name, never translated');

console.log('5) join error messages');
ok(joinErrorKey('pass', false) === 'join.passNeeded', 'a password error without a typed password asks for one');
ok(joinErrorKey('pass', true) === 'join.passWrong', 'a password error with a typed password says it is wrong');
ok(joinErrorKey('full', false) === 'join.full', 'a full room says the game is full');
ok(joinErrorKey('notfound', false) === 'join.notFound', 'a room that does not exist says so');
ok(joinErrorKey('badcode', true) === 'join.badCode', 'a malformed code points at the code format');
ok(joinErrorKey('timeout', false) === null, 'any other error falls back to the network message');

console.log('6) join screen');
const joinMarkup = panelMarkup('joinPanel');
ok(/<div id="joinPanel" class="menu-screen hidden">/.test(html), 'join screen uses the menu kit frame');
ok(/<header class="scr-head">\s*<button id="joinBack" class="back-arrow"/.test(joinMarkup), 'the back arrow sits in the header');
ok(/id="joinCode" class="txt code-input"[\s\S]*id="joinStatus"[\s\S]*id="joinName"/.test(joinMarkup), 'the status sits under the code field by default');
ok(/id="joinPassToggle" class="add-link"[\s\S]*<div id="joinPassField" class="field hidden">[\s\S]*id="joinPass"/.test(joinMarkup), 'the password field stays hidden behind its toggle');
ok(/<footer class="setup-foot">[\s\S]*id="joinSummary"[\s\S]*id="joinGo" class="btn-gold"/.test(joinMarkup), 'the footer holds the room summary and the gold join button');
ok(/onClick\('joinBack', \(\) => showPanel\('mpPanel'\)\)/.test(uiSource), 'the back arrow returns to the multiplayer hub');
const joinGoStart = uiSource.indexOf("onClick('joinGo'");
const joinGoSlice = uiSource.slice(joinGoStart, uiSource.indexOf('\n});', joinGoStart));
ok(/netJoin\(code, pass, err => \{\s*if \(err\) \{ reportJoinError\(err\); return; \}/.test(joinGoSlice), 'join errors go through reportJoinError');
const reportBody = functionBody(uiSource, 'reportJoinError');
ok(reportBody.includes("if (err === 'pass') revealJoinPassword();") && reportBody.includes("err === 'pass' ? 'joinPass' : 'joinCode'"), 'a password error opens the password field and shows the message under it');
const revealBody = functionBody(uiSource, 'revealJoinPassword') + functionBody(uiSource, 'setJoinPasswordShown');
ok(revealBody.includes("$('#joinPassField')") && revealBody.includes('.focus()'), 'opening the password field also focuses it');
ok(!functionBody(uiSource, 'updateJoinSummary').includes('innerHTML'), 'the typed code never goes through innerHTML');
ok(functionBody(uiSource, 'joinPublicGame').includes('reportJoinError(err)'), 'a public game join reports errors the same way');

console.log('7) join texts');
const i18nSource = read('js/core/i18n.js');
const enStart = i18nSource.indexOf('\n  en: {');
const textOf = (key, english) => {
  const keyIndex = i18nSource.indexOf("'" + key + "':", english ? enStart : 0);
  if (keyIndex < 0 || (!english && keyIndex > enStart)) return null;
  return /:\s*'((?:[^'\\]|\\.)*)'/.exec(i18nSource.slice(keyIndex))[1];
};
ok(textOf('queue.whyOne', false).includes('una partita') && textOf('queue.whyOne', true).includes('one game'), 'the singular queue explanation exists in it and en');
ok(/@media \(max-width:760px\) \{[^@]*#publicPanel \.scr-head h2 \{[^}]*white-space:nowrap[^}]*text-overflow:ellipsis/.test(html), 'the public games title stays on one line on small screens');
for (const key of ['join.passNeeded', 'join.passWrong', 'join.full', 'join.notFound', 'join.havePass', 'join.room']) {
  ok(textOf(key, false) && textOf(key, true), key + ' exists in it and en');
}
ok(textOf('join.passNeeded', false).startsWith('Serve la password') && textOf('join.passWrong', false).startsWith('Password sbagliata'), 'the Italian password texts match the mockup');
ok(['join.title', 'join.go'].every(key => /^[\w ]+$/.test(textOf(key, false)) && /^[\w ]+$/.test(textOf(key, true))), 'title and button carry no emoji or arrows');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
