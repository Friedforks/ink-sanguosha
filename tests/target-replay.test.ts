import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceHistory } from '../app/game-ui/target-history';
import type { PublicEvent, PublicResolution } from '../game/types';

test('同一次轮询内两张牌与响应保留各自的来源、目标和当时的结果', () => {
  const history = new Map<number, PublicResolution>();
  const events: PublicEvent[] = [
    {
      seq: 9,
      type: 'card',
      playId: 3,
      stage: 'start',
      from: 0,
      targets: [1],
      label: '杀',
    },
    {
      seq: 10,
      type: 'card',
      playId: 3,
      stage: 'response',
      from: 1,
      to: 1,
      targetKey: 0,
      remaining: 0,
      label: '闪',
    },
    {
      seq: 11,
      type: 'status',
      playId: 3,
      stage: 'result',
      to: 1,
      targetKey: 0,
      result: 'dodged',
      label: '已闪避',
    },
    { seq: 12, type: 'status', playId: 3, stage: 'finish', label: '杀' },
    {
      seq: 13,
      type: 'card',
      playId: 4,
      stage: 'start',
      from: 2,
      targets: [3, 0, 1],
      label: '南蛮入侵',
    },
    {
      seq: 14,
      type: 'status',
      playId: 4,
      stage: 'target',
      to: 3,
      targetKey: 0,
      label: '南蛮入侵',
    },
    {
      seq: 15,
      type: 'card',
      playId: 4,
      stage: 'counter',
      from: 0,
      to: 3,
      targetKey: 0,
      label: '无懈可击',
    },
    {
      seq: 16,
      type: 'status',
      playId: 4,
      stage: 'result',
      to: 3,
      targetKey: 0,
      result: 'countered',
      label: '被无懈',
    },
  ];
  const frames = events.map((e) => advanceHistory(history, e)!);
  assert.deepEqual(
    frames[0].targets.map((t) => t.seat),
    [1],
  );
  assert.equal(frames[0].targets[0].result, undefined);
  assert.equal(frames[2].targets[0].result, 'dodged');
  assert.equal(frames[4].source, 2);
  assert.deepEqual(
    frames[4].targets.map((t) => t.seat),
    [3, 0, 1],
  );
  assert.equal(frames[6].currentTarget, 3);
  assert.deepEqual(frames[6].counter, { seat: 0, depth: 1 });
  assert.equal(frames[7].targets[0].result, 'countered');
  assert.equal(history.has(3), false);
});
