import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const source = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');

const rewards = require(path.join(JS_DIR, 'missions/career-rewards.js'));
const { ACH_CATALOGUE } = require(path.join(JS_DIR, 'achievements/achievements.js'));
const { evaluateUnlocks, sanitizeLook, newlyUnlocked, careerIsStoredLook, CAREER_SHIRT_UNLOCKS, CAREER_TITLES } = rewards;

const achByCategory = {};
for (const row of ACH_CATALOGUE) (achByCategory[row.cat] || (achByCategory[row.cat] = [])).push(row.id);
const baseContext = { level: 0, achUnlocked: new Set(), achByCategory, record: { goalsDone: 0, mpWins: 0 }, streak: { best: 0 } };
const unlockedWith = changes => evaluateUnlocks({ ...baseContext, ...changes });
const shirtIds = set => [...set].filter(id => id.startsWith('shirt:'));

ok(CAREER_SHIRT_UNLOCKS.length === 12 && CAREER_TITLES.length === 8, 'catalogue holds 12 shirts and 8 titles');
ok(CAREER_SHIRT_UNLOCKS.slice(1, 8).map(entry => entry.unlock.value).join() === '3,6,9,12,15,18,21', 'shirts 1..7 unlock at rank 3,6,9,12,15,18,21');
ok(CAREER_SHIRT_UNLOCKS.slice(8).map(entry => entry.unlock.type + ':' + entry.unlock.value).join() === 'streakBest:7,streakBest:30,goalsDone:50,mpWins:10', 'shirts 8..11 unlock by streak, goals and multiplayer wins');

const atZero = unlockedWith({});
ok(shirtIds(atZero).join() === 'shirt:0' && atZero.size === 1, 'unlock_rank_shirts level 0 unlocks only the default shirt');
ok(shirtIds(unlockedWith({ level: 9 })).join() === 'shirt:0,shirt:1,shirt:2,shirt:3', 'unlock_rank_shirts level 9 unlocks shirts 0..3');
ok(shirtIds(unlockedWith({ level: 2 })).join() === 'shirt:0', 'unlock_rank_shirts level 2 is below the first threshold');
ok(unlockedWith({ level: 21 }).has('title:legend') && !unlockedWith({ level: 20 }).has('title:legend'), 'unlock_title_rank Legend I at level 21 only');

const jobsIds = achByCategory.jobs;
ok(unlockedWith({ achUnlocked: new Set(jobsIds) }).has('title:jobs'), 'unlock_title_category every jobs achievement unlocks title:jobs');
ok(!unlockedWith({ achUnlocked: new Set(jobsIds.slice(1)) }).has('title:jobs'), 'unlock_title_category one achievement missing keeps the title locked');
ok(!unlockedWith({ achUnlocked: new Set(jobsIds) }).has('title:skill'), 'unlock_title_category is per category');
ok(!unlockedWith({ achByCategory: { jobs: [] } }).has('title:jobs'), 'unlock_title_category an empty category never unlocks');

const streakGoalsMp = unlockedWith({ streak: { best: 30 }, record: { goalsDone: 100, mpWins: 25 } });
ok(['shirt:8', 'shirt:9', 'shirt:10', 'shirt:11', 'title:streak14', 'title:goals100', 'title:mpWins25'].every(id => streakGoalsMp.has(id)), 'unlock_streak_goals_mp every threshold reached unlocks its shirt and title');
const justBelow = unlockedWith({ streak: { best: 6 }, record: { goalsDone: 49, mpWins: 9 } });
ok(!['shirt:8', 'shirt:10', 'shirt:11'].some(id => justBelow.has(id)), 'unlock_streak_goals_mp one below each threshold stays locked');
ok(unlockedWith({ streak: { best: 14 } }).has('title:streak14') && !unlockedWith({ streak: { best: 13 } }).has('title:streak14'), 'unlock_streak_goals_mp streak title at 14');
ok(evaluateUnlocks({ level: 3 }).has('shirt:1'), 'evaluateUnlocks tolerates a context without achievements, record and streak');

const lockedOnly = atZero;
ok(sanitizeLook({ v: 1, shirt: 5, title: 'jobs' }, lockedOnly).shirt === 0, 'look_locked_falls_back shirt 5 at level 0 becomes 0');
ok(sanitizeLook({ v: 1, shirt: 0, title: 'jobs' }, lockedOnly).title === null, 'look_locked_falls_back a locked title becomes null');
ok(sanitizeLook({ shirt: 0, title: 'nope' }, unlockedWith({ level: 21 })).title === null, 'look_locked_falls_back an unknown title becomes null');
const fullLook = sanitizeLook({ shirt: 3, title: 'legend' }, unlockedWith({ level: 21 }));
ok(fullLook.shirt === 3 && fullLook.title === 'legend', 'sanitizeLook keeps an unlocked shirt and title');

const corruptLooks = [null, undefined, 'x', 7, [], { shirt: '3' }, { shirt: 1.5 }, { shirt: -1 }, { shirt: 99 }, { shirt: NaN }, { title: 5 }, { title: {} }, { shirt: { toString: () => '0' } }];
ok(corruptLooks.every(value => JSON.stringify(sanitizeLook(value, unlockedWith({ level: 21 }))) === '{"shirt":0,"title":null}'), 'look_rejects_corrupt garbage values give the default look');
ok(corruptLooks.every(value => !careerIsStoredLook(value)) && careerIsStoredLook({ v: 1, shirt: 11, title: 'legend' }) && careerIsStoredLook({ v: 1, shirt: 0, title: null }), 'look_rejects_corrupt stored-shape check accepts only known shirts and titles');
ok(!careerIsStoredLook({ v: 2, shirt: 0, title: null }) && !careerIsStoredLook({ v: 1, shirt: 12, title: null }) && !careerIsStoredLook({ v: 1, shirt: 0, title: 'x' }), 'look_rejects_corrupt wrong version, shirt range and title id rejected');

ok(newlyUnlocked(new Set(['shirt:0', 'shirt:1', 'title:jobs']), new Set(['shirt:0', 'shirt:1'])).join() === 'title:jobs', 'newlyUnlocked returns only ids not yet seen');
ok(newlyUnlocked(new Set(['shirt:0']), new Set(['shirt:0', 'shirt:1'])).length === 0, 'newlyUnlocked ignores seen ids that are no longer unlocked');

const netSource = source('net/net-connect.js');
const serverConfigSource = fs.readFileSync(path.join(JS_DIR, '..', 'server', 'server-config.js'), 'utf8');
const shirtColours = netSource.match(/const NET_SHIRTS = \[([^\]]*)\]/)[1].match(/#[0-9a-fA-F]{6}/g);
ok(shirtColours.length === 12 && new Set(shirtColours.map(colour => colour.toLowerCase())).size === 12, 'net_shirts_twelve client palette has 12 distinct colours');
ok(/const SHIRTS = 12;/.test(serverConfigSource), 'net_shirts_twelve server SHIRTS is 12');
ok(!shirtColours.some(colour => colour.toLowerCase() === '#20407a') && shirtColours[0] === '#e0533a', 'net_shirts_twelve police blue absent and default stays #e0533a');

const STR = new Function('localStorage', 'navigator', 'document', source('core/i18n.js') + '\n;return STR;')({ getItem: () => null, setItem() {} }, { language: 'it' }, undefined);
const requiredKeys = [...CAREER_TITLES.map(title => 'look.title.' + title.name), 'look.shirt', 'look.unlocked', 'look.summary', 'look.unlock.rank', 'look.unlock.achCategory', 'look.unlock.streakBest', 'look.unlock.goalsDone', 'look.unlock.mpWins'];
for (const language of ['it', 'en']) {
  const missing = requiredKeys.filter(key => typeof STR[language][key] !== 'string' || !STR[language][key].trim());
  ok(missing.length === 0, `i18n_look_keys ${language} has every look key (${missing.join(',') || 'none missing'})`);
}
ok(requiredKeys.every(key => !/\bturn[io]\b/i.test(STR.it[key])), 'i18n_look_keys Italian never says turno or turni');

const simBundle = ['sim-runtime.js', 'replay-runtime.js'].map(file => fs.readFileSync(path.join(JS_DIR, '..', 'server', file), 'utf8')).join('\n');
ok(!/career-(look|rewards)/.test(simBundle), 'the headless sim and replay bundles do not include the career files');
for (const file of ['career-rewards.js', 'career-look.js']) {
  const text = source('missions/' + file);
  ok(text.split('\n').length <= 181 && !/\/\/|\/\*/.test(text), `${file} stays within 180 lines without comments`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
