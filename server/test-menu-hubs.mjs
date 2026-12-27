import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { readUiSource } from './render-test-kit.mjs';

const rootDir = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const i18nSource = fs.readFileSync(path.join(rootDir, 'js', 'core/i18n.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const menuStart = html.indexOf('<div id="menuPanel"');
const menuMarkup = html.slice(menuStart, html.indexOf('<div id="spHubPanel"', menuStart));
const indexIn = (source, needle) => source.indexOf(needle);
const inOrder = (source, needles) => needles.every((needle, position) => indexIn(source, needle) >= 0 && (position === 0 || indexIn(source, needle) > indexIn(source, needles[position - 1])));

console.log('1) home layout');
{
  ok(menuStart > 0, '#menuPanel exists');
  ok(inOrder(menuMarkup, ['id="menuName"', 'id="profileBtn"', 'id="playBtn"', 'id="mpBtn"', 'id="settingsBtn"']), 'playing-as line, Profile, Singleplayer, Multiplayer, Settings in order');
  ok(['moreBtn', 'menuMore', 'todayStrip', 'challengeBtn'].every(id => !menuMarkup.includes(`id="${id}"`)), 'home holds no More group, today strip or daily challenge');
  ok(['mutatorWeek', 'loadBtn', 'shiftBtn', 'raceBtn'].every(id => !menuMarkup.includes(id)), 'home no longer holds the week strip, resume, shifts or races');
  ok(!menuMarkup.includes('id="menuHello"'), 'old hello line is gone');
}

console.log('2b) reduced motion');
{
  const reducedMotionStart = html.indexOf('@media (prefers-reduced-motion:reduce)');
  const animationDeclaration = html.indexOf('animation:none !important', reducedMotionStart);
  const animationRuleStart = html.lastIndexOf('}', animationDeclaration) + 1;
  const animationSelectors = html.slice(animationRuleStart, html.indexOf('{', animationRuleStart)).split(',').map(selector => selector.trim());
  ok(reducedMotionStart > 0 && animationSelectors.includes('#menuPanel'), 'home panel entrance animation is disabled under reduced motion');
}

console.log('3) i18n');
{
  ok(i18nSource.includes(`'menu.playingAs': 'Giochi come <b id="menuName"></b>'`), 'it playing-as');
  ok(i18nSource.includes(`'menu.playingAs': 'Playing as <b id="menuName"></b>'`), 'en playing-as');
  ok(i18nSource.includes(`'menu.playSub': 'Gira libero o corri contro il tempo'`), 'it play subtitle');
  ok(i18nSource.includes(`'menu.playSub': 'Roam free or race the clock'`), 'en play subtitle');
  ok(i18nSource.includes(`'menu.mpSub': 'Partite pubbliche, stanze e inviti'`), 'it multiplayer subtitle');
  ok(i18nSource.includes(`'menu.mpSub': 'Public games, rooms and invites'`), 'en multiplayer subtitle');
  ok(!i18nSource.includes(`'menu.hello'`), 'menu.hello is gone');
  ok(!html.includes('menu.hello'), 'html no longer references menu.hello');
}

console.log('4) singleplayer hub');
{
  const uiSource = readUiSource();
  const hubStart = html.indexOf('<div id="spHubPanel"');
  const hubMarkup = html.slice(hubStart, html.indexOf('<div id="challengePanel"', hubStart));
  ok(hubStart > menuStart && /PANELS = \[[^\]]*'spHubPanel'/.test(uiSource), '#spHubPanel exists after the home and is in PANELS');
  ok(inOrder(hubMarkup, ['id="spHubBack"', 'id="spResumeBtn"', 'id="spNewGameBtn"', 'id="challengeBtn"', 'id="shiftBtn"', 'id="raceBtn"', 'id="survBtn"']), 'hub holds back, free play first, daily challenge, shifts, races, survival in order');
  const survivalCard = hubMarkup.slice(hubMarkup.indexOf('<button id="survBtn"'));
  ok(survivalCard.startsWith('<button id="survBtn" class="hub-card">') && survivalCard.includes('ico hub-caret') && survivalCard.includes('data-i18n="spHub.survival"') && survivalCard.includes('data-i18n="spHub.survivalSub"'), 'survival card is an enabled hub button with title, subtitle and caret');
  ok(!hubMarkup.includes('aria-disabled="true"') && !html.includes('spHub.soon') && !html.includes('is-soon') && !html.includes('hub-soon'), 'the coming soon card, badge and styles are gone');
  const shiftCard = hubMarkup.slice(hubMarkup.indexOf('id="shiftBtn"'), hubMarkup.indexOf('id="raceBtn"'));
  ok(shiftCard.includes('id="spShiftTally"') && inOrder(shiftCard, ['data-medal="gold"', 'data-medal="silver"', 'data-medal="bronze"']), 'tally with three medal spans sits inside the shifts card');
  const raceCard = hubMarkup.slice(hubMarkup.indexOf('id="raceBtn"'), hubMarkup.indexOf('id="survBtn"'));
  ok(raceCard.includes('#ph-flag-checkered') && raceCard.includes('data-i18n="race.menu"') && raceCard.includes('data-i18n="spHub.raceSub"'), 'races card has the flag icon, title and subtitle');
  const cardOf = id => { const start = hubMarkup.indexOf('<button id="' + id + '"'); return hubMarkup.slice(start, hubMarkup.indexOf('</button>', start)); };
  ok(cardOf('spResumeBtn').includes('<span class="hub-icon"><svg class="ico" aria-hidden="true"><use href="#ph-play-fill">') && cardOf('shiftBtn').includes('<span class="hub-icon"><svg class="ico" aria-hidden="true"><use href="#ph-briefcase">'), 'resume and shifts cards use icon tiles like the other cards');
  ok(!html.includes('hub-thumb') && !html.includes('icons/mode-'), 'the photo thumbnails are gone');
  const functionBody = name => uiSource.slice(uiSource.indexOf('function ' + name + '()'), uiSource.indexOf('\n}', uiSource.indexOf('function ' + name + '()')));
  const openSpHubBody = functionBody('openSpHub');
  ok(openSpHubBody.includes("showPanel('spHubPanel')") && openSpHubBody.includes('netActive()'), 'openSpHub hides races online and shows the hub');
  ok(openSpHubBody.includes('syncFreePlayCards();') && !html.includes('id="loadBtn"'), 'openSpHub syncs the resume and new game cards; the old load button stays gone');
  ok(hubMarkup.includes('<button id="spResumeBtn" class="hub-card hidden">'), 'the resume card starts hidden until a save is found');
  const showMenuBody = functionBody('showMenu');
  ok(!showMenuBody.includes('hasSave') && !showMenuBody.includes('raceBtn'), 'showMenu no longer touches resume or races');
  ok(!showMenuBody.includes('setMenuMoreOpen') && !showMenuBody.includes('renderTodayStrip') && !showMenuBody.includes('renderChallengeButton'), 'showMenu renders no More group, today strip or daily challenge');
  ok(uiSource.includes("onClick('playBtn', openSpHub);") && uiSource.includes("onClick('spHubBack', showMenu);"), 'Singleplayer opens the hub and the hub goes back home');
  ok(uiSource.includes("onClick('shiftBack', openSpHub);") && uiSource.includes("onClick('raceBack', openSpHub);"), 'free play, shifts and races go back to the hub');
  ok(uiSource.includes("onClick('spResumeBtn', startFreePlay);") && uiSource.includes("onClick('spNewGameBtn', startNewFreePlay);"), 'resume and new game cards start the game directly');
  const reducedMotionStart = html.indexOf('@media (prefers-reduced-motion:reduce)');
  ok(html.slice(reducedMotionStart, html.indexOf('transition:none !important', reducedMotionStart)).includes('#spHubPanel .hub-card'), 'hub card transitions are disabled under reduced motion');
  const tallyKeys = ['spHub.title', 'spHub.resume', 'spHub.resumeSub', 'spHub.newGame', 'spHub.newGameSub', 'spHub.newGameConfirm', 'spHub.shiftsSub', 'spHub.raceSub', 'spHub.survival', 'spHub.survivalSub', 'spHub.tally'];
  ok(!i18nSource.includes("'spHub.soon'"), 'the coming soon key is gone');
  ok(tallyKeys.every(key => i18nSource.split(`'${key}':`).length === 3), 'every hub key exists in it and en');
  ok(i18nSource.includes(`'spHub.raceSub': 'Corri sui circuiti della città'`) && i18nSource.includes(`'spHub.raceSub': 'Race the city circuits'`), 'race subtitle copy');
  ok(i18nSource.includes(`'spHub.tally': '{gold} ori, {silver} argenti, {bronze} bronzi'`) && i18nSource.includes(`'spHub.tally': '{gold} gold, {silver} silver, {bronze} bronze'`), 'tally label copy');
  const survivalPanelStart = html.indexOf('<div id="survPanel"');
  const survivalPanel = html.slice(survivalPanelStart, html.indexOf('<div id="racePanel"', survivalPanelStart));
  ok(survivalPanelStart > hubStart && /PANELS = \[[^\]]*'survPanel'/.test(uiSource), '#survPanel exists and is in PANELS');
  ok(survivalPanel.startsWith('<div id="survPanel" class="menu-screen hidden">') && inOrder(survivalPanel, ['id="survBack"', 'data-i18n="surv.title"', 'data-i18n="surv.lead"', 'data-i18n="surv.rules"', 'id="survBest"', 'id="survBoard"', 'id="survStart"']), 'survival panel holds back, title, rules, best line, board and start in order');
  ok(!/<p[\s>]/.test(survivalPanel), 'no paragraph inside the survival panel, so the #start p rules cannot leak in');
  ok(uiSource.includes("onClick('survBtn', () => { renderSurvivalPanel(); showPanel('survPanel'); });") && uiSource.includes("onClick('survStart', launchSurvivalRun);") && uiSource.includes("onClick('survBoard', openSurvivalBoard);") && uiSource.includes("onClick('survBack', openSpHub);"), 'survival card, start, board and back are wired');
  const survivalMobileStart = html.indexOf('#survPanel { padding:16px; }');
  ok(survivalMobileStart > html.indexOf('@media (max-width:760px) {') && html.lastIndexOf('@media (max-width:760px) {', survivalMobileStart) > html.indexOf('@media (max-width:760px) {'), 'the survival mobile rules sit in their own 760px block after the shared one');
  ok(['surv.title', 'surv.lead', 'surv.rules', 'surv.best', 'surv.noBest', 'surv.start', 'surv.board'].every(key => i18nSource.split(`'${key}':`).length === 3), 'every survival panel key exists in it and en');
}

console.log('5) against the clock');
{
  const italianBlock = i18nSource.slice(0, i18nSource.indexOf('\n  en: {'));
  ok(!/turno|turni/i.test(italianBlock), 'no turno or turni left in the Italian block');
  ok(i18nSource.includes(`'menu.shifts': 'Contro il tempo'`) && i18nSource.includes(`'menu.shifts': 'Against the clock'`), 'menu.shifts renamed in both languages');
  ok(i18nSource.includes(`'board.shifts': 'Contro il tempo online'`) && i18nSource.includes(`'board.shifts': 'Against the clock online'`), 'board shifts tab renamed in both languages');
  ok(!html.includes('shiftNext'), 'the footer next-medal line is gone');
  const shiftMarkup = html.slice(html.indexOf('<div id="shiftPanel"'), html.indexOf('<div id="racePanel"'));
  ok(shiftMarkup.includes('id="shiftBack"') && shiftMarkup.includes('id="shiftList"') && shiftMarkup.includes('class="menu-screen hidden"'), 'shift panel keeps its back and list ids on the menu screen shell');
  const reducedMotionStart = html.indexOf('@media (prefers-reduced-motion:reduce)');
  const mediaOpenBrace = html.indexOf('{', reducedMotionStart);
  const ruleOpenBrace = html.indexOf('{', mediaOpenBrace + 1);
  const transitionSelectors = html.slice(mediaOpenBrace + 1, ruleOpenBrace).split(',').map(selector => selector.trim());
  ok(transitionSelectors.includes('#shiftPanel .job') && transitionSelectors.includes('#shiftPanel .job-go'), 'job row and job-go transitions are listed under reduced motion');
}

console.log('free play launch');
{
  const uiSource = readUiSource();
  const hubMarkup = html.slice(html.indexOf('<div id="spHubPanel"'), html.indexOf('<div id="challengePanel"'));
  ok(!html.includes('id="spPanel"') && !html.includes('id="spGo"') && !html.includes('id="pauseSave"'), 'no free play setup screen and no manual save button are left');
  ok(!uiSource.includes('openSpPanel') && !uiSource.includes("onClick('spGo'") && !uiSource.includes("onClick('pauseSave'") && !uiSource.includes("onClick('loadBtn'"), 'no setup, manual save or manual load handlers are left');
  ok(inOrder(hubMarkup, ['id="spHubBack"', 'id="spResumeBtn"', 'id="spNewGameBtn"', 'id="challengeBtn"']), 'resume then new game are the first cards of the list');
  const startBody = uiSource.slice(uiSource.indexOf('function startFreePlay()'), uiSource.indexOf('\n}', uiSource.indexOf('function startFreePlay()')));
  ok(startBody.includes("if (savedFreePlay()) store.set('loadIntent', true);") && startBody.includes("store.set('spIntent', { ...FREE_PLAY_NEW_GAME, name: playerName, code: ISLAND_CODE, seedNonce: islandMakeSeedNonce() })"), 'free play resumes the save, otherwise starts a fresh island');
  ok(startBody.includes("location.hash = 'room=' + ISLAND_CODE;") && startBody.includes('location.reload();'), 'free play always reloads onto the island');
}

console.log('multiplayer hub');
{
  const uiSource = readUiSource();
  const kitSource = fs.readFileSync(path.join(rootDir, 'js', 'ui/menu-kit.js'), 'utf8');
  const mpStart = html.indexOf('<div id="mpPanel"');
  const mpMarkup = html.slice(mpStart, html.indexOf('<div id="publicPanel"', mpStart));
  const tagOf = id => { const at = mpMarkup.indexOf('id="' + id + '"'); return mpMarkup.slice(mpMarkup.lastIndexOf('<', at), mpMarkup.indexOf('>', at) + 1); };
  ok(mpStart > 0 && /PANELS = \[[^\]]*'mpPanel'/.test(uiSource) && /^<div id="mpPanel" class="menu-screen hidden">/.test(mpMarkup), '#mpPanel is a menu screen listed in PANELS');
  ok(inOrder(mpMarkup, ['id="mpBack"', 'id="mpPublicBtn"', 'id="mpHostBtn"', 'id="mpJoinCode"', 'id="mpJoinGo"', 'data-i18n="mp.tabNote"']), 'back, public, host, code field, join button, tab note in order');
  const codeTag = tagOf('mpJoinCode');
  ok(codeTag.includes('maxlength="12"') && codeTag.includes('autocomplete="off"') && codeTag.includes('spellcheck="false"') && /class="[^"]*\bjoin-code\b/.test(codeTag), 'code field has maxlength 12, no autocomplete, no spellcheck, the join-code class');
  const codeRuleStart = html.indexOf('#mpPanel .join-code {');
  ok(codeRuleStart > 0 && html.slice(codeRuleStart, html.indexOf('}', codeRuleStart)).includes("'JetBrains Mono'"), 'join-code uses the mono font');
  ok(!html.includes('mpJoinBtn') && !uiSource.includes('mpJoinBtn'), 'the old join button is gone');
  ok(!i18nSource.includes("'mp.note'") && !html.includes('mp.note'), 'the old multiplayer note is gone');
  ok(html.indexOf('id="mpPublicBtn"') < html.indexOf('id="mpHostBtn"'), 'public button stays before host button');
  const startParagraphSelectors = [...html.matchAll(/([^{}]*#start p[^{}]*)\{/g)].flatMap(match => match[1].split(',').map(selector => selector.trim()));
  const hubNoteTag = mpMarkup.slice(mpMarkup.lastIndexOf('<', mpMarkup.indexOf('data-i18n="mp.tabNote"')), mpMarkup.indexOf('>', mpMarkup.indexOf('data-i18n="mp.tabNote"')) + 1);
  ok(startParagraphSelectors.includes('#start p') && /^<div class="hub-note"/.test(hubNoteTag) && !/^<p[\s>]/.test(hubNoteTag), 'hub note is a div so the game #start p rules cannot reach it');
  ok(['mp.publicSub', 'mp.hostSub', 'mp.joinSub', 'mp.joinGo', 'mp.tabNote'].every(key => mpMarkup.includes('data-i18n="' + key + '"')), 'every hub text carries its i18n key');
  const reducedMotionStart = html.indexOf('@media (prefers-reduced-motion:reduce)');
  const reducedSelectors = html.slice(reducedMotionStart, html.indexOf('transition:none !important', reducedMotionStart)).split(',').map(entry => entry.trim());
  ok(reducedSelectors.includes('#mpPanel .hub-card'), 'multiplayer hub card transitions are disabled under reduced motion');
  const mpCardRule = html.slice(html.indexOf('#mpPanel .hub-card, #spHubPanel .hub-card, #profileHubPanel .hub-card {'), html.indexOf('}', html.indexOf('#mpPanel .hub-card, #spHubPanel .hub-card, #profileHubPanel .hub-card {')));
  ok(mpCardRule.includes('transition:') && /\.hub-card\s*\{/.test(mpCardRule), 'the shared card rule that carries the transition covers #mpPanel');

  const hubFunctionStart = uiSource.indexOf('function joinFromHub()');
  const hubFunctionSource = uiSource.slice(hubFunctionStart, uiSource.indexOf('\n}', hubFunctionStart) + 2);
  ok(hubFunctionStart > 0 && hubFunctionSource.indexOf('showJoinPanel()') > 0 && hubFunctionSource.indexOf('showJoinPanel()') < hubFunctionSource.indexOf("$('#joinGo').onclick()"), 'joinFromHub shows the join panel before it runs the join');
  ok(!/innerHTML|insertAdjacentHTML/.test(hubFunctionSource) && !/innerHTML|insertAdjacentHTML/.test(uiSource.slice(uiSource.indexOf("const hubCodeInput"), uiSource.indexOf("for (const id of ['joinCode'"))), 'the invite field never goes through HTML');
  ok(uiSource.includes("onClick('mpJoinGo', joinFromHub);") && /hubCodeInput\.addEventListener\('keydown', e => \{ if \(e\.key === 'Enter'\) joinFromHub\(\); \}\);/.test(uiSource) && uiSource.includes("hubCodeInput.value = parseInviteCode(pasted) || pasted;"), 'button, Enter and paste are wired');

  const runJoinFromHub = typedCode => {
    const calls = [];
    const elements = { '#mpJoinCode': { value: typedCode }, '#joinCode': { value: '' }, '#joinStatus': { textContent: '' }, '#joinGo': { onclick() { calls.push('joinGo'); } } };
    const context = vm.createContext({
      $: selector => elements[selector],
      t: key => '<' + key + '>',
      showJoinPanel() { calls.push('showJoinPanel'); },
    });
    vm.runInContext(kitSource + hubFunctionSource, context);
    context.joinFromHub();
    return { calls: calls.join(','), joinCode: elements['#joinCode'].value, status: elements['#joinStatus'].textContent, invite: context.joinInvite, parseInviteArena: context.parseInviteArena };
  };
  const arenaLink = runJoinFromHub('https://x/#room=abc123&arena=a1b2c3d4e5f6');
  ok(arenaLink.joinCode === 'ABC123' && arenaLink.calls === 'showJoinPanel,joinGo' && JSON.stringify(arenaLink.invite) === '{"code":"ABC123","arenaId":"a1b2c3d4e5f6"}', 'an invite link with an arena keeps the arena for the join');
  const inviteArenaOf = arenaLink.parseInviteArena;
  ok(inviteArenaOf('#arena=a1b2c3d4e5f6&room=ABC123') === 'a1b2c3d4e5f6' && inviteArenaOf('https://x/#room=ABC123') === null && inviteArenaOf('#room=ABC123&arena=A1B2C3D4E5F6') === null && inviteArenaOf('#room=ABC123&arena=a1b2c3d4e5f6x') === null && inviteArenaOf('?xarena=a1b2c3d4e5f6') === null, 'the invite arena is a 12-char lowercase id behind # or &');
  const good = runJoinFromHub(' abc123 ');
  ok(good.calls === 'showJoinPanel,joinGo' && good.joinCode === 'ABC123' && good.status === '', 'a valid code fills the join panel and runs the join');
  const link = runJoinFromHub('https://x/#room=abc123');
  ok(link.joinCode === 'ABC123' && link.calls === 'showJoinPanel,joinGo', 'an invite link is reduced to its code');
  const bad = runJoinFromHub('junk!');
  ok(bad.calls === 'showJoinPanel' && bad.joinCode === 'junk!' && bad.status === '<join.badCode>', 'a bad code opens the join panel with the raw text and the bad code status, without joining');
}

console.log('create game');
{
  const uiSource = readUiSource();
  const hostStart = html.indexOf('<div id="hostPanel"');
  const hostMarkup = html.slice(hostStart, html.indexOf('<div id="queuePanel"', hostStart));
  const segmentValues = inputId => {
    const start = hostMarkup.indexOf('data-input="' + inputId + '"');
    return [...hostMarkup.slice(start, hostMarkup.indexOf('</div>', start)).matchAll(/data-value="([^"]+)"/g)].map(match => match[1]).join(',');
  };
  ok(hostStart > 0 && /<div id="hostPanel" class="menu-screen hidden">/.test(hostMarkup), '#hostPanel is a menu screen');
  ok(hostMarkup.includes('id="hostBack"') && hostMarkup.includes('class="back-arrow"') && hostMarkup.includes('data-i18n="host.title"'), 'header has the back arrow and the title');
  ok([['hostVisibility', 'public'], ['hostMax', '4'], ['hostPolice', 'on'], ['hostDuration', '10'], ['hostDayNight', 'on']].every(([id, value]) => hostMarkup.includes('<input type="hidden" id="' + id + '" value="' + value + '">')), 'the five value inputs are hidden inputs with their defaults');
  ok((hostMarkup.match(/<select/g) || []).length === 1 && hostMarkup.includes('<select id="hostArena" class="txt">'), 'the only select in the host panel is the arena picker, styled as a text field');
  ok(segmentValues('hostVisibility') === 'public,private' && segmentValues('hostMax') === '2,3,4,6,8' && segmentValues('hostPolice') === 'on,off' && segmentValues('hostDuration') === '5,10,15,30,60' && segmentValues('hostDayNight') === 'on,off' && !hostMarkup.includes('hostSize'), 'segment values per field, with no map size choice');
  ok(/<button[^>]*id="hostPassToggle"[\s\S]*?data-i18n="host\.addPass"/.test(hostMarkup) && /id="hostPassField"[^>]*>/.test(hostMarkup) && inOrder(hostMarkup, ['id="hostPassToggle"', 'id="hostPassField"', 'id="hostPass"']), 'password link and field exist, link first');
  ok(!hostMarkup.includes('spMutators') && !hostMarkup.includes('mut-card') && !hostMarkup.includes('mut-grid'), 'no mutators in multiplayer');
  ok(inOrder(hostMarkup, ['id="hostTitle"', 'data-input="hostVisibility"', 'id="hostPassToggle"', 'data-input="hostMax"', 'data-input="hostPolice"', 'data-input="hostDuration"', 'data-input="hostDayNight"', 'id="hostArena"', 'id="hostSummary"', 'id="hostGo"']), 'fields run name, visibility, password, players, police, duration, day and night, arena, then the footer');
  ok(/id="hostGo" class="btn-gold"/.test(hostMarkup) && hostMarkup.includes('data-i18n="host.go"') && hostMarkup.includes('id="hostStatus"'), 'create button is the gold button and the status line stays');
  ok(!/<p[\s>]/.test(hostMarkup), 'no paragraph inside the panel, so the game #start p rules cannot leak in');
  ok(['host.visPublic', 'host.visPrivate', 'host.addPass', 'host.max', 'host.policeOn', 'host.policeOff', 'host.go'].every(key => (i18nSource.match(new RegExp("'" + key + "':", 'g')) || []).length === 2), 'the host copy keys exist in both languages');
  ok([2, 3, 4, 6, 8].every(count => !i18nSource.includes("'host.p" + count + "'")), 'the per-count player keys are gone');
  ok(/'host\.visPublic': 'Pubblica',/.test(i18nSource) && /'host\.visPublic': 'Public',/.test(i18nSource) && /'host\.go': 'Crea la stanza',/.test(i18nSource) && /'host\.go': 'Create the room',/.test(i18nSource), 'host copy is plain, with no emoji');

  const mobileStart = html.indexOf('@media (max-width:760px) {');
  let depth = 0, mobileEnd = mobileStart;
  for (let at = html.indexOf('{', mobileStart); at < html.length; at++) {
    if (html[at] === '{') depth++;
    else if (html[at] === '}' && --depth === 0) { mobileEnd = at; break; }
  }
  const mobileBlock = html.slice(html.indexOf('{', mobileStart) + 1, mobileEnd);
  const mobileRules = [...mobileBlock.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(match => ({ selectors: match[1].split(',').map(selector => selector.trim()), body: match[2] }));
  const mobileDeclares = (selector, declaration) => mobileRules.some(rule => rule.selectors.includes(selector) && rule.body.includes(declaration));
  ok(mobileDeclares('#hostPanel .setup-foot', 'position:sticky'), 'mobile: the create footer is sticky');
  ok(mobileDeclares('#hostPanel .setup-foot .btn-gold', 'flex:1'), 'mobile: the create button fills the footer');
  ok(mobileDeclares('#hostPanel #hostSummary', 'display:none'), 'mobile: the summary is hidden');
  ok(mobileDeclares('#hostPanel .field.row .lbl', 'white-space:nowrap') && mobileDeclares('#hostPanel .field.row .seg button', 'min-width:38px'), 'mobile: inline rows keep the label on one line with 38px buttons');
  ok(mobileDeclares('#start:has(#hostPanel:not(.hidden)) #credits', 'display:none'), 'mobile: credits are hidden while the create panel is open');
  ok(mobileDeclares('#start:has(#hostPanel:not(.hidden))', 'padding-left:0') && mobileDeclares('#start:has(#hostPanel:not(.hidden))', 'padding-right:0'), 'mobile: #start has no side padding while the create panel is open');
  ok(mobileDeclares('#hostPanel .seg button', 'height:38px'), 'mobile: segments are 38px high');
  ok(mobileDeclares('#hostPanel .setup-body', 'grid-template-columns:1fr'), 'mobile: one column');
  ok(mobileDeclares('#hostPanel .setup-foot', 'position:sticky; bottom:-20px;'), 'mobile: the sticky create footer reaches down to the credits');
  const shortScreenStart = html.indexOf('@media (max-height:560px) {');
  const shortScreenBlock = html.slice(shortScreenStart, html.indexOf('\n  }', shortScreenStart));
  ok(!shortScreenBlock.includes('#spPanel') && shortScreenBlock.includes('#hostPanel .setup-foot { bottom:-40px; }'), 'short screens: the create footer keeps its own offset');

  const reducedMotionStart = html.indexOf('@media (prefers-reduced-motion:reduce)');
  const mediaOpenBrace = html.indexOf('{', reducedMotionStart);
  const ruleOpenBrace = html.indexOf('{', mediaOpenBrace + 1);
  const transitionSelectors = html.slice(mediaOpenBrace + 1, ruleOpenBrace).split(',').map(selector => selector.trim());
  const hostTransitionSelectors = [...html.matchAll(/\n\s*([^{}\n]*#hostPanel[^{}]*)\{[^}]*transition:/g)].flatMap(match => match[1].split(',').map(selector => selector.trim())).filter(selector => selector.includes('#hostPanel'));
  ok(hostTransitionSelectors.every(selector => transitionSelectors.includes(selector)), 'every #hostPanel transition is listed under reduced motion');

  const functionBody = name => uiSource.slice(uiSource.indexOf('function ' + name + '('), uiSource.indexOf('\n}', uiSource.indexOf('function ' + name + '(')) + 2);
  const makeHostWorld = ({ visibility, pass, mapSize = 'P' }) => {
    const elements = {};
    const element = (id, value = '') => elements[id] = { value, classes: new Set(), focused: false, textContent: '', classList: { toggle(name, force) { force ? elements[id].classes.add(name) : elements[id].classes.delete(name); } }, focus() { elements[id].focused = true; } };
    element('hostVisibility', visibility); element('hostPass', pass); element('hostPassField'); element('hostPassToggle');
    element('hostMax', '6'); element('hostPolice', 'off'); element('hostDuration', '15'); element('hostDayNight', 'off'); element('hostSummary');
    const context = vm.createContext({ $: selector => elements[selector.slice(1)] || null, matchSummaryParts: options => [JSON.stringify(options)], hostMapSize: () => mapSize });
    vm.runInContext('let hostPassRevealed = false;\n' + ['syncHostPassField', 'revealHostPass', 'renderHostSummary'].map(functionBody).join('\n'), context);
    return { elements, run: code => vm.runInContext(code, context) };
  };
  const publicWorld = makeHostWorld({ visibility: 'public', pass: '' });
  publicWorld.run('syncHostPassField()');
  ok(publicWorld.elements.hostPassToggle.classes.has('hidden') && publicWorld.elements.hostPassField.classes.has('hidden'), 'public room: link and password field are hidden');
  const privateWorld = makeHostWorld({ visibility: 'private', pass: '' });
  privateWorld.run('syncHostPassField()');
  ok(!privateWorld.elements.hostPassToggle.classes.has('hidden') && privateWorld.elements.hostPassField.classes.has('hidden'), 'private room without a password: only the link shows');
  privateWorld.run('revealHostPass()');
  ok(privateWorld.elements.hostPassToggle.classes.has('hidden') && !privateWorld.elements.hostPassField.classes.has('hidden') && privateWorld.elements.hostPass.focused, 'the link opens the password field and focuses it');
  const filledWorld = makeHostWorld({ visibility: 'private', pass: 'secret' });
  filledWorld.run('syncHostPassField()');
  ok(!filledWorld.elements.hostPassField.classes.has('hidden') && filledWorld.elements.hostPassToggle.classes.has('hidden'), 'private room with a password opens the field directly');
  const switchedWorld = makeHostWorld({ visibility: 'private', pass: 'secret' });
  switchedWorld.run('revealHostPass()');
  switchedWorld.elements.hostVisibility.value = 'public';
  switchedWorld.run('syncHostPassField()');
  ok(switchedWorld.elements.hostPass.value === '' && switchedWorld.elements.hostPassField.classes.has('hidden') && switchedWorld.elements.hostPassToggle.classes.has('hidden'), 'switching to public hides and clears a typed password');
  switchedWorld.elements.hostVisibility.value = 'private';
  switchedWorld.run('syncHostPassField()');
  ok(switchedWorld.elements.hostPassField.classes.has('hidden') && !switchedWorld.elements.hostPassToggle.classes.has('hidden'), 'back to private the password starts closed and empty');
  filledWorld.run('renderHostSummary()');
  const summaryOptions = JSON.parse(filledWorld.elements.hostSummary.textContent);
  ok(summaryOptions.visibility === 'private' && summaryOptions.maxPlayers === 6 && summaryOptions.police === false && summaryOptions.minutes === 15 && summaryOptions.size === 'P' && summaryOptions.dayNight === false, 'the summary carries visibility, players, police, minutes, day and night from the inputs, and the small map by default');
  const arenaWorld = makeHostWorld({ visibility: 'public', pass: '', mapSize: 'G' });
  arenaWorld.run('renderHostSummary()');
  ok(JSON.parse(arenaWorld.elements.hostSummary.textContent).size === 'G', 'the summary shows the size of the picked arena');

  const openBody = uiSource.slice(uiSource.indexOf("onClick('mpHostBtn'"), uiSource.indexOf("onClick('hostBack'"));
  const hostInputIds = (uiSource.match(/const HOST_INPUT_IDS = \[([^\]]*)\];/) || ['', ''])[1].split(',').map(id => id.trim().replace(/'/g, ''));
  ok(hostInputIds.join(',') === 'hostVisibility,hostMax,hostPolice,hostDuration,hostDayNight' && openBody.includes('for (const inputId of HOST_INPUT_IDS) syncSegmentedControl(inputId);') && openBody.indexOf('renderHostSummary();') > openBody.indexOf('syncSegmentedControl') && openBody.indexOf('renderHostSummary();') < openBody.indexOf('syncHostPassField();'), 'opening the form syncs the five segments, then the summary, then the password field');
  ok(uiSource.includes("input.addEventListener('change', refreshHostSetup)") && uiSource.includes("onClick('hostPassToggle', revealHostPass)"), 'segment changes refresh the form and the link reveals the password');
}

console.log('6) hall of fame');
{
  const italianBlock = i18nSource.slice(0, i18nSource.indexOf('\n  en: {'));
  const englishBlock = i18nSource.slice(i18nSource.indexOf('\n  en: {'));
  const entry = (block, key) => (block.match(new RegExp(`'${key.replace('.', '\\.')}': '([^']*)'`)) || [])[1];
  ok(/<button id="boardBtn" class="big secondary">\s*<span class="big-t" data-i18n="menu\.board">Hall of Fame<\/span>/.test(html), 'home entry default label is Hall of Fame');
  ok(!/id="(scoresBtn|lbBtn)"/.test(html), 'no scoresBtn or lbBtn in the page');
  ok(/<h2 data-i18n="board\.title">Hall of Fame<\/h2>/.test(html), 'board panel heading default is Hall of Fame');
  ok(entry(italianBlock, 'menu.board') === 'Hall of Fame' && entry(englishBlock, 'menu.board') === 'Hall of Fame', 'menu.board is Hall of Fame in it and en');
  ok(entry(italianBlock, 'board.title') === 'Hall of Fame' && entry(englishBlock, 'board.title') === 'Hall of Fame', 'board.title is Hall of Fame in it and en, no emoji');
  ok(entry(italianBlock, 'board.missions') === 'Contro il tempo' && entry(englishBlock, 'board.missions') === 'Against the clock', 'board.missions tab label per language');
  ok(entry(italianBlock, 'board.missionsShort') === 'A tempo' && entry(englishBlock, 'board.missionsShort') === 'Clock', 'board.missionsShort short tab label per language');
  const boardTabsSource = fs.readFileSync(path.join(rootDir, 'js', 'ui/board-tabs.js'), 'utf8');
  ok(boardTabsSource.includes("registerBoardTab({ id: 'missions', labelKey: 'board.missions'"), 'tab id missions stays');
  ok(fs.readFileSync(path.join(rootDir, 'js', 'ui/boards-ui.js'), 'utf8').includes("registerBoardTab({ id: 'shifts'"), 'shifts tab stays registered');
}

console.log('7) hub title and logo');
{
  const hubSelector = ':is(#spHubPanel, #mpPanel, #profileHubPanel)';
  const styles = html.slice(html.indexOf('<style'), html.lastIndexOf('</style>'));
  const hubRules = [...styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(match => /#spHubPanel|#mpPanel|#profileHubPanel/.test(match[1]) && /\.scr-head h2|\.hub-d/.test(match[1]));
  ok(hubRules.length > 0 && hubRules.every(match => !match[2].includes('position:fixed')), 'hub titles and descriptions stay inside the card, so they cannot overlap the logo');
  ok(!styles.includes(hubSelector + ' { background:none;'), 'the hubs keep the solid card background');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
