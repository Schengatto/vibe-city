import fs from 'node:fs';
import path from 'node:path';

const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8').replaceAll('\r\n', '\n');
const styles = html.slice(html.indexOf('<style'), html.lastIndexOf('</style>'));

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const HUBS = ':is(#spHubPanel, #mpPanel, #profileHubPanel)';
const SUBMENU_LOGO = '#start:not(:has(> :is(#menuPanel, #namePanel, #arenaEditorPanel):not(.hidden))) h1';
const SUBMENU_CARD = '#start > :is(.menu-screen, .panel):not(#menuPanel, #namePanel, #arenaEditorPanel)';

const blockFrom = start => {
  let depth = 0;
  for (let at = styles.indexOf('{', start); at < styles.length; at++) {
    if (styles[at] === '{') depth++;
    else if (styles[at] === '}' && --depth === 0) return styles.slice(start, at + 1);
  }
  return '';
};
const mediaBlocks = condition => {
  const blocks = [];
  for (let at = styles.indexOf(condition); at >= 0; at = styles.indexOf(condition, at + 1)) blocks.push(blockFrom(at));
  return blocks.join('\n');
};
const bodyOf = (selector, source = styles) => {
  const at = source.indexOf('  ' + selector + ' {');
  return at < 0 ? '' : source.slice(source.indexOf('{', at) + 1, source.indexOf('}', at));
};

console.log('small logo in the submenus');
{
  ok(/font-size:30px/.test(bodyOf(SUBMENU_LOGO)) && /margin-bottom:auto/.test(bodyOf(SUBMENU_LOGO)), 'every submenu shows a 30px logo pinned to the top, except home, name card and arena editor');
  ok(/font-size:22px/.test(bodyOf(SUBMENU_LOGO, mediaBlocks('@media (max-width:760px) {'))), 'the logo is 22px on phones');
  ok(/font-size:24px/.test(bodyOf(SUBMENU_LOGO, mediaBlocks('@media (min-width:761px) and (max-height:700px) {'))), 'the logo is 24px on short desktop windows');
  ok(/display:none/.test(bodyOf('#start:not(:has(> :is(#menuPanel, #namePanel):not(.hidden))) .tag')), 'the tagline shows only on the home and the name card');
  ok(/margin-bottom:auto/.test(bodyOf(SUBMENU_CARD)), 'the open card is centred in the space below the logo');
  const logoHiders = [...styles.matchAll(/([^{}]*):is\(h1, \.tag\) \{ display:none; \}/g)].map(match => match[1].trim());
  ok(logoHiders.join() === '#start:has(#arenaEditorPanel:not(.hidden))', 'only the arena editor hides the logo');
}

console.log('solid cards');
{
  ok(/background:var\(--menu-ink-900\)/.test(bodyOf('#start > .menu-screen')), 'menu screens have an opaque background');
  ok(/background:var\(--menu-ink-900\)/.test(bodyOf('.panel')) && !/backdrop-filter/.test(bodyOf('.panel')), 'the races panel has the same opaque background');
  const hubCard = bodyOf('#mpPanel .hub-card, #spHubPanel .hub-card, #profileHubPanel .hub-card');
  ok(/background:var\(--menu-ink-800\)/.test(hubCard) && /display:grid/.test(hubCard) && /text-align:left/.test(hubCard), 'hub entries are solid left-aligned cards');
  ok(!new RegExp(HUBS.replace(/[()]/g, '\\$&') + '[^{}]*\\{[^}]*(background:none|display:none|justify-content:center)').test(styles), 'no hub rule makes the cards transparent, centred or hides their parts');
  const selected = HUBS + ' button.hub-card:is(.is-selected, :hover, :focus-visible)';
  ok(/background:var\(--vc-mint\)/.test(bodyOf(selected)) && /color:var\(--vc-ink\)/.test(bodyOf(selected + ' :is(.hub-t, .hub-d, .hub-caret)')), 'the selected card is mint with dark text');
  ok(/color:var\(--vc-ink\)/.test(bodyOf('#mpPanel .join-go')) && !/background/.test(bodyOf('#mpPanel .join-go:hover')), 'the join button keeps its mint background under the dark text on hover');
}

console.log('time and medals');
{
  const pill = bodyOf('#spHubPanel :is(.hub-time, .hub-tally > span)');
  ok(/font:700 18px/.test(pill) && /color:#fff/.test(pill) && /background:var\(--menu-ink-950\)/.test(pill), 'daily time and medal counts are white 18px bold on dark pills');
  ok(/font-size:24px/.test(bodyOf('#spHubPanel .hub-tally .ico')), 'medal icons are 24px');
  ok(/display:none/.test(bodyOf('#spHubPanel .hub-time:empty')), 'the time pill is hidden while it has no text');
}

console.log('career and achievements fit the screen');
{
  for (const panel of ['#careerPanel', '#achPanel']) {
    const rule = bodyOf(panel);
    ok(/flex-shrink:1/.test(rule) && /min-height:300px/.test(rule), panel + ' shrinks to the free height');
    ok(!new RegExp(panel + ' \\{[^}]*max-height:').test(styles), panel + ' has no fixed height guess');
    ok(/overflow-y:auto/.test(bodyOf(panel.replace('Panel', 'Content'))), panel + ' scrolls only its content');
  }
  ok(/minmax\(0,1fr\) minmax\(0,1fr\)/.test(bodyOf('#careerContent', mediaBlocks('@media (min-width:900px) {'))), 'the career has two columns from 900px');
  ok(/width:8px/.test(bodyOf('#careerContent::-webkit-scrollbar')), 'the career scrollbar is themed');
}

console.log('page scrollbar');
{
  const mouseOnly = mediaBlocks('@media (hover:hover) and (pointer:fine) {');
  ok(/width:8px/.test(bodyOf('#start::-webkit-scrollbar', mouseOnly)) && styles.split('#start::-webkit-scrollbar {').length === 2, 'the themed page scrollbar is limited to mouse devices, so it takes no room on phones');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
