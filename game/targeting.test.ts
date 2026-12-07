import assert from 'node:assert/strict';
import test from 'node:test';
import { act, getDecision, view } from './engine';
import { conserved, give, pick, play, table } from './card-test-support';
import type { Game } from './types';
import { makeRoom, project } from '../server/room';

const spectator = (g: Game) => view(g, null);
const saved = (g: Game): Game => JSON.parse(JSON.stringify(g));
const card = (id: number) => 'card:' + id;
function current(g: Game) {
  const resolution = spectator(g).resolution;
  assert.ok(resolution, '应有当前或最近完成的用牌');
  return resolution;
}
function trace(g: Game, id: number) {
  return spectator(g).events.filter((e) => e.playId === id);
}
function target(g: Game, originalSeat: number) {
  const t = current(g).targets.find((t) => t.originalSeat === originalSeat);
  assert.ok(t, '缺少原目标座位 ' + originalSeat);
  return t;
}
function awaiting(g: Game, seat: number) {
  const d = getDecision(g);
  assert.ok(d);
  assert.equal(d.seat, seat);
  return d;
}

test('公开出牌编号 · 私下选择与取消不创建用牌，连续两张同名杀分别编号', () => {
  const g = table();
  g.players[0].hero = '张飞';
  const first = give(g, 0, '杀'),
    second = give(g, 0, '杀');
  play(g, first);
  const targets = awaiting(g, 0).options.filter((o) =>
    o.id.startsWith('seat:'),
  );
  assert.ok(targets.length > 0);
  for (const o of targets) assert.equal(o.targetSeat, Number(o.id.slice(5)));
  assert.equal(spectator(g).resolution, null);
  pick(g, 'cancel');
  assert.equal(spectator(g).resolution, null);
  play(g, first);
  pick(g, 'seat:1');
  const a = current(g);
  assert.equal(a.name, '杀');
  assert.equal(a.source, 0);
  assert.equal(a.parentId, null);
  assert.equal(a.phase, 'finished');
  assert.deepEqual(
    a.targets.map((t) => t.seat),
    [1],
  );
  assert.equal(a.targets[0].result, 'hit');
  play(g, second);
  pick(g, 'seat:4');
  const b = current(g);
  assert.ok(b.id > a.id);
  assert.deepEqual(
    b.targets.map((t) => t.seat),
    [4],
  );
  for (const [id, seat] of [
    [a.id, 1],
    [b.id, 4],
  ]) {
    const entries = trace(g, id),
      starts = entries.filter((e) => e.stage === 'start');
    assert.equal(starts.length, 1);
    assert.deepEqual(starts[0].targets, [seat]);
    assert.ok(entries.some((e) => e.stage === 'finish'));
  }
  assert.equal(g.players[1].hp, 3);
  assert.equal(g.players[4].hp, 3);
  conserved(g);
});

test('南蛮入侵 · 同一用牌分别无懈、出杀、受伤；重连从当前目标继续', () => {
  const g = table(),
    invasion = give(g, 0, '南蛮入侵'),
    nullify = give(g, 1, '无懈可击');
  const defend = give(g, 2, '杀'),
    last = give(g, 4, '杀');
  play(g, invasion);
  awaiting(g, 1);
  const original = current(g);
  assert.deepEqual(
    original.targets.map((t) => t.seat),
    [1, 2, 3, 4],
  );
  assert.equal(original.currentTarget, 1);
  assert.equal(original.counter, null);
  assert.equal(original.responder, null);
  pick(g, card(nullify));
  awaiting(g, 2);
  assert.equal(current(g).id, original.id);
  assert.equal(current(g).currentTarget, 2);
  assert.equal(target(g, 1).result, 'countered');
  assert.equal(target(g, 2).state, 'active');
  assert.equal(target(g, 3).state, 'pending');
  assert.equal(target(g, 4).state, 'pending');
  const copy = saved(g);
  assert.deepEqual(spectator(copy).resolution, spectator(g).resolution);
  assert.deepEqual(getDecision(copy), getDecision(g));
  for (const game of [g, copy]) {
    pick(game, card(defend));
    awaiting(game, 4);
    assert.equal(target(game, 2).result, 'answered');
    assert.equal(target(game, 3).result, 'hit');
    pick(game, card(last));
    assert.equal(current(game).phase, 'finished');
    conserved(game);
    assert.deepEqual(
      current(game).targets.map((t) => t.result),
      ['countered', 'answered', 'hit', 'answered'],
    );
    assert.deepEqual(
      game.players.map((p) => p.hp),
      [4, 4, 4, 3, 4],
    );
  }
  assert.deepEqual(spectator(copy), spectator(g));
  const entries = trace(g, original.id);
  assert.ok(entries.some((e) => e.stage === 'counter' && e.from === 1));
  assert.ok(entries.some((e) => e.stage === 'response' && e.from === 2));
  for (const t of current(g).targets) {
    assert.ok(
      entries.some(
        (e) =>
          e.stage === 'result' &&
          e.targetKey === t.key &&
          e.result === t.result,
      ),
    );
  }
});

test('反无懈 · 仅公开已打出的反制，奇偶结算仅影响对应的一个目标', () => {
  const g = table(),
    trick = give(g, 0, '南蛮入侵'),
    first = give(g, 1, '无懈可击'),
    second = give(g, 2, '无懈可击');
  give(g, 1, '杀');
  const last = give(g, 4, '杀');
  play(g, trick);
  const id = current(g).id;
  assert.equal(current(g).counter, null);
  assert.equal(current(g).responder, null);
  pick(g, card(first));
  awaiting(g, 2);
  assert.deepEqual(current(g).counter, { seat: 1, depth: 1 });
  assert.notEqual(
    current(g).responder,
    2,
    '尚未打出第二张无懈不能暴露其持有者',
  );
  pick(g, card(second));
  awaiting(g, 1);
  assert.equal(current(g).id, id);
  pick(g, 'pass');
  awaiting(g, 4);
  pick(g, card(last));
  assert.deepEqual(
    current(g).targets.map((t) => t.result),
    ['hit', 'hit', 'hit', 'answered'],
  );
  assert.deepEqual(
    trace(g, id)
      .filter((e) => e.stage === 'counter')
      .map((e) => e.from),
    [1, 2],
  );
});

test('无双 · 第一闪只减少剩余需求，第二闪与放弃分别产生闪避和伤害', () => {
  for (const both of [false, true]) {
    const g = table();
    g.players[0].hero = '吕布';
    const s = give(g, 0, '杀'),
      a = give(g, 1, '闪'),
      b = give(g, 1, '闪');
    play(g, s);
    pick(g, 'seat:1');
    awaiting(g, 1);
    const id = current(g).id,
      key = target(g, 1).key;
    assert.equal(current(g).required, 2);
    assert.equal(current(g).remaining, 2);
    assert.equal(current(g).responder, 1);
    pick(g, card(a));
    awaiting(g, 1);
    assert.equal(current(g).id, id);
    assert.equal(current(g).currentKey, key);
    assert.equal(current(g).remaining, 1);
    assert.equal(target(g, 1).state, 'active');
    assert.equal(target(g, 1).result, undefined);
    assert.equal(g.players[1].hp, 4);
    pick(g, both ? card(b) : 'pass');
    assert.equal(target(g, 1).result, both ? 'dodged' : 'hit');
    assert.equal(g.players[1].hp, both ? 4 : 3);
    assert.deepEqual(
      trace(g, id)
        .filter((e) => e.stage === 'start')
        .map((e) => e.label),
      ['杀'],
    );
    conserved(g);
  }
});

test('方天画戟与流离 · 重定向沿用原编号，重合的目标保留各自的结算结果', () => {
  const g = table();
  g.players[1].hero = '大乔';
  give(g, 0, '方天画戟', 'equip');
  const s = give(g, 0, '杀'),
    cost = give(g, 1, '桃'),
    dodge = give(g, 2, '闪');
  play(g, s);
  pick(g, 'seat:1');
  pick(g, 'seat:2');
  pick(g, 'confirm');
  const original = current(g),
    oldKey = target(g, 1).key,
    secondKey = target(g, 2).key;
  assert.notEqual(oldKey, secondKey);
  awaiting(g, 1);
  pick(g, 'liuli:' + cost);
  pick(g, 'seat:2');
  awaiting(g, 2);
  const redirected = current(g);
  assert.equal(redirected.id, original.id);
  assert.deepEqual(
    redirected.targets.map((t) => t.seat),
    [2, 2],
  );
  assert.equal(target(g, 1).key, oldKey);
  assert.equal(target(g, 2).key, secondKey);
  assert.equal(target(g, 1).originalSeat, 1);
  assert.equal(target(g, 1).seat, 2);
  const handling = redirected.currentKey;
  assert.ok(handling !== null);
  pick(g, card(dodge));
  assert.deepEqual(
    current(g)
      .targets.map((t) => t.result)
      .sort(),
    ['dodged', 'hit'],
  );
  assert.equal(
    current(g).targets.find((t) => t.key === handling)?.result,
    'dodged',
  );
  assert.deepEqual(
    g.players.map((p) => p.hp),
    [4, 4, 3, 4, 4],
  );
  const events = trace(g, original.id);
  assert.equal(events.filter((e) => e.stage === 'start').length, 1);
  assert.ok(
    events.some(
      (e) =>
        e.stage === 'redirect' &&
        e.targetKey === oldKey &&
        e.previousTarget === 1 &&
        e.to === 2,
    ),
  );
});

test('借刀杀人 · 持刀者的杀开启子用牌，响应完成后回到原锦囊', () => {
  const g = table();
  const knife = give(g, 0, '借刀杀人'),
    weapon = give(g, 1, '青釭剑', 'equip');
  const slash = give(g, 1, '杀'),
    dodge = give(g, 2, '闪');
  play(g, knife);
  pick(g, 'seat:1');
  pick(g, 'seat:2');
  awaiting(g, 1);
  const parent = current(g);
  assert.equal(parent.name, '借刀杀人');
  assert.equal(parent.source, 0);
  assert.deepEqual(
    parent.targets.map((t) => t.seat),
    [1, 2],
  );
  assert.equal(parent.secondary, 2);
  pick(g, card(slash));
  awaiting(g, 2);
  const child = current(g);
  assert.equal(child.name, '杀');
  assert.equal(child.source, 1);
  assert.equal(child.parentId, parent.id);
  assert.ok(child.id > parent.id);
  assert.deepEqual(
    child.targets.map((t) => t.seat),
    [2],
  );
  const copy = saved(g);
  assert.deepEqual(
    spectator(copy).resolutionStack.map((r) => r.id),
    [parent.id, child.id],
  );
  pick(copy, card(dodge));
  assert.equal(current(copy).id, parent.id);
  assert.equal(current(copy).phase, 'finished');
  assert.ok(
    current(copy).targets.every(
      (t) => t.state === 'done' || t.state === 'skipped',
    ),
  );
  assert.deepEqual(spectator(copy).resolutionStack, []);
  assert.ok(copy.players[1].equip.includes(weapon));
  assert.equal(copy.players[2].hp, 4);
  assert.ok(
    trace(copy, child.id).some(
      (e) => e.stage === 'result' && e.result === 'dodged',
    ),
  );
  const childEnd = trace(copy, child.id).find((e) => e.stage === 'finish')!;
  const parentEnd = trace(copy, parent.id).find((e) => e.stage === 'finish')!;
  assert.ok(childEnd.seq < parentEnd.seq);
  conserved(copy);
});

test('借刀交出武器 · 受迫攻击的角色不虚构打出杀和受伤结果', () => {
  const g = table();
  const knife = give(g, 0, '借刀杀人'),
    weapon = give(g, 1, '青釭剑', 'equip');
  play(g, knife);
  pick(g, 'seat:1');
  pick(g, 'seat:2');
  const done = current(g);
  assert.equal(done.name, '借刀杀人');
  assert.equal(done.phase, 'finished');
  assert.equal(target(g, 2).result, 'skipped');
  assert.equal(g.players[2].hp, 4);
  assert.ok(g.players[0].hand.includes(weapon));
  assert.deepEqual(
    spectator(g)
      .events.filter((e) => e.stage === 'start')
      .map((e) => e.label),
    ['借刀杀人'],
  );
});

test('决斗 · 目标和实际应答人可分离，轮流打出的杀不创建其他用牌编号', () => {
  const g = table(),
    duel = give(g, 0, '决斗'),
    first = give(g, 1, '杀'),
    reply = give(g, 0, '杀');
  play(g, duel);
  pick(g, 'seat:1');
  const id = current(g).id;
  assert.equal(current(g).currentTarget, 1);
  assert.equal(current(g).responder, 1);
  pick(g, card(first));
  awaiting(g, 0);
  assert.equal(current(g).id, id);
  assert.equal(current(g).currentTarget, 1);
  assert.equal(current(g).responder, 0);
  assert.deepEqual(
    current(g).targets.map((t) => t.originalSeat),
    [1],
  );
  pick(g, card(reply));
  assert.equal(g.players[1].hp, 3);
  const events = trace(g, id);
  assert.deepEqual(
    events.filter((e) => e.stage === 'response').map((e) => e.from),
    [1, 0],
  );
  assert.equal(events.filter((e) => e.stage === 'start').length, 1);
});

test('多目标杀 · 每人独立等待、闪避、防具免伤或命中，全程只提交一次出杀', () => {
  const g = table();
  give(g, 0, '方天画戟', 'equip');
  const slash = give(g, 0, '杀', 'hand', '黑桃'),
    dodge = give(g, 1, '闪');
  give(g, 2, '仁王盾', 'equip');
  give(g, 3, '闪');
  play(g, slash);
  pick(g, 'seat:3');
  pick(g, 'seat:1');
  pick(g, 'seat:2');
  const id = current(g).id;
  assert.equal(current(g).currentTarget, 1);
  assert.equal(target(g, 3).state, 'pending');
  pick(g, card(dodge));
  awaiting(g, 3);
  assert.equal(current(g).currentTarget, 3);
  assert.equal(target(g, 1).result, 'dodged');
  assert.equal(target(g, 2).result, 'prevented');
  assert.equal(target(g, 3).state, 'active');
  pick(g, 'pass');
  assert.equal(target(g, 3).result, 'hit');
  assert.equal(g.turn.slashes, 1);
  assert.deepEqual(
    trace(g, id)
      .filter((e) => e.stage === 'result')
      .map((e) => e.to),
    [1, 2, 3],
  );
  assert.ok(current(g).targets.every((t) => t.state === 'done'));
});

test('连续快照 · 已结束出牌可重连查看，旧快照及公开目标列表不能被后续行动改写', () => {
  const g = table();
  g.players[0].hero = '张飞';
  const first = give(g, 0, '杀'),
    second = give(g, 0, '杀'),
    dodge = give(g, 1, '闪');
  play(g, first);
  pick(g, 'seat:1');
  const observed = spectator(g),
    frozen = JSON.stringify(observed);
  pick(g, card(dodge));
  play(g, second);
  pick(g, 'seat:4');
  assert.equal(JSON.stringify(observed), frozen);
  const restored = saved(g);
  assert.deepEqual(spectator(restored).resolution, spectator(g).resolution);
  assert.deepEqual(spectator(restored).events, spectator(g).events);
  assert.equal(spectator(restored).resolutionStack.length, 0);
  assert.notEqual(current(restored).id, observed.resolution!.id);
});

test('旧房间迁移 · 只有历史 lastPlay 的存档仍可继续，后续出牌编号不会复用旧编号', () => {
  const g = table();
  delete g.resolutionStack;
  delete g.lastResolution;
  delete g.playSerial;
  g.lastPlay = { seq: 74, from: 3, targets: [2], name: '杀' };
  const first = give(g, 0, '杀');
  const restored = saved(g);
  assert.equal(spectator(restored).resolution, null);
  assert.deepEqual(spectator(restored).resolutionStack, []);
  play(restored, first);
  pick(restored, 'seat:1');
  assert.ok(current(restored).id > 74);
  assert.equal(current(restored).phase, 'finished');
  assert.equal(current(restored).targets[0].result, 'hit');
  conserved(restored);
});

test('公开视角 · 未付费的无懈与流离候选不会暴露给其他人，断线不能重复提交', () => {
  const g = table(),
    trick = give(g, 0, '南蛮入侵'),
    secret = give(g, 3, '无懈可击');
  const shared = (game: Game) => {
    const room = makeRoom('ABCDE2', 'host', { name: '房主', size: 5 }, 100);
    room.game = game;
    room.phase = 'playing';
    room.seats = game.players.map((p, i) => ({
      kind: 'human',
      name: p.name,
      owner: 'u' + i,
    }));
    return room;
  };
  play(g, trick);
  const privateAnswer = awaiting(g, 3);
  assert.ok(privateAnswer.options.some((o) => o.id === card(secret)));
  for (const uid of ['u0', 'u1', 'visitor']) {
    const pov = project(shared(g), uid, 'all', 100);
    assert.equal(pov.decision, null);
    assert.equal(pov.game!.resolution!.counter, null);
    assert.equal(pov.game!.resolution!.responder, null);
    assert.equal(pov.game!.players[3].hand, undefined);
    assert.ok(!JSON.stringify(pov.game!.resolution).includes('无懈可击'));
    assert.ok(!pov.game!.events.some((e) => e.label === '无懈可击'));
  }
  // Change only who holds the same hidden counter. Public target data must be identical.
  const other = table();
  give(other, 0, '南蛮入侵');
  give(other, 4, '无懈可击');
  play(other, trick);
  assert.equal(awaiting(other, 4).prompt, privateAnswer.prompt);
  assert.deepEqual(spectator(other).resolution, spectator(g).resolution);
  assert.deepEqual(spectator(other).events, spectator(g).events);
  const resumed = saved(g);
  pick(resumed, card(secret));
  const before = JSON.stringify(resumed);
  assert.throws(() => act(resumed, 3, privateAnswer.id, card(secret)));
  assert.equal(JSON.stringify(resumed), before);
  const liuli = table();
  liuli.players[1].hero = '大乔';
  const s = give(liuli, 0, '杀'),
    cost = give(liuli, 1, '桃');
  play(liuli, s);
  pick(liuli, 'seat:1');
  const committed = structuredClone(spectator(liuli).resolution);
  pick(liuli, 'liuli:' + cost);
  const privateRedirect = awaiting(liuli, 1);
  assert.ok(privateRedirect.options.some((o) => o.targetSeat === 2));
  assert.equal(project(shared(liuli), 'u2', 'all', 100).decision, null);
  assert.deepEqual(spectator(liuli).resolution, committed);
  assert.ok(!spectator(liuli).events.some((e) => e.stage === 'redirect'));
});
