import { emit, order } from './shared';
import type { Game, PublicResolution, TargetResult, Task } from './types';

export function currentPlay(g: Game, id?: number) {
  return id === undefined
    ? undefined
    : g.resolutionStack?.find((p) => p.id === id);
}
export function openPlay(
  g: Game,
  source: number | null,
  name: string,
  seats: number[],
  secondary: number | null = null,
) {
  const stack = (g.resolutionStack ??= []);
  const id = (g.playSerial ?? g.lastPlay?.seq ?? 0) + 1;
  g.playSerial = id;
  const single = seats.length === 1;
  const p: PublicResolution = {
    id,
    parentId: stack.at(-1)?.id ?? null,
    source,
    name,
    phase: 'resolving',
    targets: seats.map((seat, key) => ({
      key,
      seat,
      originalSeat: seat,
      state: single ? 'active' : 'pending',
    })),
    order: seats.map((_, key) => key),
    currentKey: single ? 0 : null,
    currentTarget: single ? seats[0] : null,
    secondary,
    responder: null,
    required: 0,
    remaining: 0,
    counter: null,
  };
  stack.push(p);
  emit(g, {
    type: 'card',
    from: source ?? undefined,
    to: single ? seats[0] : undefined,
    label: name,
    stage: 'start',
    playId: id,
    targets: [...seats],
  });
  return id;
}
function resetDemand(p: PublicResolution) {
  p.responder = null;
  p.required = 0;
  p.remaining = 0;
  p.counter = null;
}
export function startTarget(
  g: Game,
  id: number | undefined,
  key: number | undefined,
) {
  const p = currentPlay(g, id),
    r = key === undefined ? undefined : p?.targets[key];
  if (!p || !r || r.state === 'done' || r.state === 'skipped') return;
  if (!g.players[r.seat]?.alive) {
    targetResult(g, id, key, 'skipped', '目标已阵亡');
    return;
  }
  if (p.currentKey === key && r.state === 'active') return;
  r.state = 'active';
  p.currentKey = r.key;
  p.currentTarget = r.seat;
  resetDemand(p);
  emit(g, {
    type: 'status',
    from: p.source ?? undefined,
    to: r.seat,
    label: p.name,
    playId: p.id,
    stage: 'target',
    targetKey: r.key,
  });
}
export function demand(
  g: Game,
  t: Task,
  seat: number,
  required: number,
  remaining: number,
) {
  const p = currentPlay(g, t.playId);
  if (!p) return;
  startTarget(g, t.playId, t.targetKey);
  p.responder = seat;
  p.required = required;
  p.remaining = remaining;
}
export function recordResponse(g: Game, t: Task, seat: number) {
  const p = currentPlay(g, t.playId);
  if (!p) return false;
  if (t.name === '无懈可击') {
    p.counter = { seat, depth: (p.counter?.depth ?? 0) + 1 };
    const target = p.targets[t.targetKey];
    if (target) (target.counterSeats ??= []).push(seat);
    emit(g, {
      type: 'card',
      from: seat,
      to: p.currentTarget ?? undefined,
      label: t.name,
      playId: p.id,
      targetKey: t.targetKey,
      stage: 'counter',
      counterDepth: p.counter.depth,
    });
  } else {
    p.remaining = Math.max(0, p.remaining - 1);
    emit(g, {
      type: 'card',
      from: seat,
      to: p.currentTarget ?? undefined,
      label: t.name,
      playId: p.id,
      targetKey: t.targetKey,
      stage: 'response',
      remaining: p.remaining,
    });
  }
  return true;
}
export function endCounter(g: Game, id?: number) {
  const p = currentPlay(g, id);
  if (p) p.counter = null;
}
export function redirectTarget(
  g: Game,
  id: number | undefined,
  from: number,
  to: number,
  reason='流离',
) {
  const p = currentPlay(g, id),
    r = p?.targets.find(
      (t) => t.seat === from && t.state !== 'done' && t.state !== 'skipped',
    );
  if (!p || !r) return;
  r.seat = to;
  const living = order(g, g.active);
  p.order = p.targets
    .slice()
    .sort((a, b) => living.indexOf(a.seat) - living.indexOf(b.seat))
    .map((row) => row.key);
  if (p.currentKey === r.key) p.currentTarget = to;
  emit(g, {
    type: 'status',
    from: p.source ?? undefined,
    to,
    previousTarget: from,
    label: reason,
    playId: p.id,
    stage: 'redirect',
    targetKey: r.key,
    targets: p.targets.map((t) => t.seat),
    order: [...p.order],
  });
}
export function targetResult(
  g: Game,
  id: number | undefined,
  key: number | undefined,
  result: TargetResult,
  label: string,
  actualSeat?: number,
  actualFrom?: number | null,
) {
  const p = currentPlay(g, id),
    r = key === undefined ? undefined : p?.targets[key];
  if (!p || !r || r.result) return;
  r.state = result === 'skipped' ? 'skipped' : 'done';
  r.result = result;
  r.label = label;
  r.resultSeat = actualSeat ?? r.seat;
  if (actualFrom !== undefined) r.resultFrom = actualFrom;
  if (p.currentKey === r.key) resetDemand(p);
  const from = actualFrom === undefined ? p.source : actualFrom;
  emit(g, {
    type: 'status',
    from: from ?? undefined,
    to: r.resultSeat,
    label,
    stage: 'result',
    playId: p.id,
    targetKey: r.key,
    result,
  });
}
export function closePlay(g: Game, id?: number, terminal = false) {
  const p = currentPlay(g, id);
  if (!p) return;
  for (const r of p.targets)
    if (!r.result) {
      const skip =
        terminal ||
        !g.players[r.seat]?.alive ||
        (p.name === '借刀杀人' && r.key === 1);
      targetResult(
        g,
        id,
        r.key,
        skip ? 'skipped' : 'resolved',
        skip ? '未执行' : '已生效',
      );
    }
  p.phase = 'finished';
  p.currentKey = null;
  p.currentTarget = null;
  resetDemand(p);
  emit(g, {
    type: 'status',
    from: p.source ?? undefined,
    label: p.name,
    stage: 'finish',
    playId: p.id,
  });
  const stack = g.resolutionStack!;
  stack.splice(stack.indexOf(p), 1);
  g.lastResolution = p;
  const parent = currentPlay(g, p.parentId ?? undefined);
  if (
    parent?.name === '借刀杀人' &&
    parent.currentKey === 1 &&
    p.source === parent.targets[0].seat
  ) {
    const r = p.targets.find((t) => t.originalSeat === parent.secondary);
    if (r?.result)
      targetResult(
        g,
        parent.id,
        1,
        r.result,
        r.label ?? '已结算',
        r.resultSeat,
        r.resultFrom,
      );
  }
}
export function snapshot(p: PublicResolution) {
  return {
    ...p,
    order: p.order ? [...p.order] : p.targets.map((t) => t.key),
    targets: p.targets.map((t) => ({
      ...t,
      ...(t.counterSeats ? { counterSeats: [...t.counterSeats] } : {}),
    })),
    counter: p.counter ? { ...p.counter } : null,
  };
}
