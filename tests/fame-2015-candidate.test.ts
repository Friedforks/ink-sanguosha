import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { heroes, expansionNames, validRuleset, heroesForRuleset, standardHeroes, mythologyHeroes } from '../game/catalog';
import { kingdomHeroes } from '../game/kingdoms-catalog';
import {
  FAME_2015_CANDIDATES,
  FAME_2015_OFFICIAL_IDS,
  FAME_2015_PACK,
  FAME_2015_PACK_LABEL,
  appendFame2015Heroes,
  fame2015CandidateEnabled,
  fame2015CandidateHeroes,
  fame2015HeroAsset,
  mobileFame2015Heroes,
  mobileFame2015Ids,
  playableFame2015Candidates,
  playableFame2015Heroes,
} from '../game/expansions/fame-2015-candidate';
import type { Fame2015Candidate } from '../game/expansions/fame-2015-candidate';

const mapHero = (h: { name: string; pack: string; portrait: number }) => ({
  name: h.name,
  pack: h.pack,
  portrait: h.portrait,
});
const sourceUrls = (c: Fame2015Candidate) => c.sources.map((s) => s.url).join('\n');
const sourceEvidence = (c: Fame2015Candidate) => c.sources.map((s) => s.evidence).join('\n');

test('default OFF', () => {
  assert.equal(fame2015CandidateEnabled({}), false);
  assert.equal(fame2015CandidateEnabled({ INK_CANDIDATE_FAME2015: '0' }), false);
  assert.equal(fame2015CandidateEnabled({ INK_CANDIDATE_FAME2015: '1' }), true);
  assert.equal(heroes.some((h) => h.name === '夏侯氏'), false);
  assert.equal(heroes.some((h) => h.name === '曹叡'), false);
  assert.deepEqual(playableFame2015Heroes(), []);
  assert.deepEqual(Object.keys(expansionNames).sort(), [
    'breakthrough',
    'fame2011',
    'fame2011Jie',
    'fame2012',
    'fire',
    'forest',
    'mountain',
    'shadow',
    'sp',
    'thunder',
    'wind',
  ]);
  assert.equal(validRuleset('fame2015'), false);
  assert.equal(heroesForRuleset('fame2015').some((h) => h.name === '夏侯氏'), false);
});

test('official metadata', () => {
  assert.ok(FAME_2015_PACK);
  assert.equal(FAME_2015_OFFICIAL_IDS['夏侯氏'], 189);
  assert.equal(FAME_2015_OFFICIAL_IDS['曹叡'], 185);

  const xiahou = FAME_2015_CANDIDATES.find((c: Fame2015Candidate) => c.name === '夏侯氏');
  const caorui = FAME_2015_CANDIDATES.find((c: Fame2015Candidate) => c.name === '曹叡');
  assert.ok(xiahou);
  assert.ok(caorui);

  assert.equal(xiahou.officialId, 189);
  assert.equal(xiahou.stableId, 'fame2015:189');
  assert.equal(xiahou.faction, '蜀');
  assert.equal(xiahou.hp, 3);
  assert.equal(xiahou.gender, '女');
  assert.deepEqual(xiahou.skills.map((s) => s.name), ['樵拾', '燕语']);
  assert.equal(xiahou.portrait, 600);
  assert.equal(xiahou.status, 'verified');
  assert.equal(xiahou.playable, true);
  assert.deepEqual(xiahou.blockers ?? [], []);
  assert.equal(xiahou.placeholderArt, true);

  assert.equal(caorui.officialId, 185);
  assert.equal(caorui.stableId, 'fame2015:185');
  assert.equal(caorui.faction, '魏');
  assert.equal(caorui.hp, 3);
  assert.equal(caorui.gender, '男');
  assert.deepEqual(caorui.skills.map((s) => s.name), ['恢拓', '明鉴', '兴衰']);
  assert.equal(caorui.portrait, 601);
  assert.equal(caorui.status, 'verified');
  assert.equal(caorui.playable, true);
  assert.deepEqual(caorui.blockers, []);
  const mobile = mobileFame2015Heroes();
  assert.ok(mobile.some(h => h.name === '曹叡'));
  assert.ok(mobile.some(h => h.name === '夏侯氏'));
  assert.equal(new Set(mobile.map(h => h.portrait)).size, mobile.length);
  for (const h of mobile) {
    assert.ok(mobileFame2015Ids[h.name]);
    assert.equal(h.pack, 'fame2015');
  }
  assert.equal(caorui.placeholderArt, true);

  const playable = playableFame2015Candidates();
  assert.deepEqual(playable.map((h) => h.name), ['夏侯氏']);
  assert.equal(playable.some((h) => h.name === '曹叡'), false);
  const candidateHeroes = fame2015CandidateHeroes();
  assert.equal(candidateHeroes.length, 1);
  assert.equal(candidateHeroes[0].name, '夏侯氏');
  assert.equal(candidateHeroes[0].pack, 'fame2015');
  assert.equal(candidateHeroes[0].portrait, 600);

  const xUrls = sourceUrls(xiahou);
  for (const part of ['api/generals/189', 'hero-info.html?id=189', 'pc/hero-detail-189.html', 'news-detail-185.html']) assert.ok(xUrls.includes(part));
  const cUrls = sourceUrls(caorui);
  for (const part of ['api/generals/185', 'hero-info.html?id=185', 'pc/hero-detail-185.html', 'news-detail-185.html']) assert.ok(cUrls.includes(part));

  const xEvidence = sourceEvidence(xiahou);
  assert.ok(xEvidence.includes('life=3'));
  assert.ok(xEvidence.includes('sex=2'));
  const cEvidence = sourceEvidence(caorui);
  assert.ok(cEvidence.includes('life=3'));
  assert.ok(cEvidence.includes('sex=1'));

  const huituo = caorui.skills.find((s) => s.name === '恢拓');
  assert.ok(huituo);
  assert.ok(huituo.description.includes('你可以令一名角色判定'));
  assert.ok(huituo.description.includes('该角色'));
  const xingshuai = caorui.skills.find((s) => s.name === '兴衰');
  assert.ok(xingshuai);
  assert.ok(xingshuai.description.includes('你可以令其他魏势力角色依次选择'));
  assert.ok(xingshuai.description.includes('每位选择同意'));

  assert.ok(FAME_2015_PACK_LABEL.includes('部分收录'));
});

test('append preserves old data', () => {
  assert.equal(mythologyHeroes.length, 85);
  assert.equal(standardHeroes.length, 25);

  const base = heroes.map(mapHero);
  const off = appendFame2015Heroes(heroes, false);
  assert.deepEqual(off.map(mapHero), base);
  assert.equal(off.some((h) => h.name === '夏侯氏'), false);

  const appended = appendFame2015Heroes(heroes, true);
  assert.equal(appended.length, heroes.length + 1);
  assert.deepEqual(appended.slice(0, heroes.length).map(mapHero), base);
  assert.equal(appended[appended.length - 1].name, '夏侯氏');
  assert.equal(appended[appended.length - 1].portrait, 600);
  assert.equal(appended[appended.length - 1].pack, 'fame2015');
  assert.deepEqual(heroes.map(mapHero), base);

  const byName = Object.fromEntries(heroes.map((h) => [h.name, h]));
  assert.equal(byName['曹操'].portrait, 0);
  assert.equal(byName['曹植'].portrait, 100);
  assert.equal(byName['曹昂'].portrait, 400);
  assert.equal(byName['界于禁'].portrait, 500);

  assert.equal(heroes.some((h) => h.portrait === 600), false);
  assert.equal(kingdomHeroes.some((h) => h.portrait === 600), false);
});

test('placeholder art', () => {
  assert.equal(fame2015HeroAsset('夏侯氏'), '/assets/heroes/590f-4faf-6c0f.webp');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const buf = readFileSync(join(root, 'public/assets/heroes/590f-4faf-6c0f.webp'));
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  let vp8Chunks = 0;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const fourCC = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (fourCC === 'VP8 ' || fourCC === 'VP8L') vp8Chunks += 1;
    offset += 8 + size + (size % 2);
  }
  assert.equal(vp8Chunks, 1);
});

test('candidate room opt-in child process', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const script = `
import {createGame,getDecision,act} from './game/engine.ts';
import {heroes,heroesForRuleset} from './game/catalog.ts';
const roster=heroesForRuleset('all').map(h=>h.name);
const g=createGame(['甲','乙','丙','丁','戊'],2015,'all','free');
const d=getDecision(g);
if(!d) throw new Error('no draft decision');
const ids=d.options.map(o=>o.id);
act(g,d.seat,d.id,'hero:夏侯氏');
const hero=heroes.find(h=>h.name==='夏侯氏');
console.log(JSON.stringify({rosterHas:roster.includes('夏侯氏'),picksX:ids.includes('hero:夏侯氏'),picksC:ids.includes('hero:曹叡'),picked:g.players.some(p=>p.hero==='夏侯氏'),skills:hero?hero.skills.map(s=>s.name):[]}));
`;
  const output = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    cwd: root,
    env: { ...process.env, INK_CANDIDATE_FAME2015: '1' },
    encoding: 'utf8',
    timeout: 60000,
  });
  const lines = output.trim().split(/\r?\n/).filter(Boolean);
  assert.deepEqual(JSON.parse(lines[lines.length - 1]), {
    rosterHas: true,
    picksX: true,
    picksC: false,
    picked: true,
    skills: ['樵拾', '燕语'],
  });
});
