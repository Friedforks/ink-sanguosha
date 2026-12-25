import { guardAIOrdering } from '../game/practice/response-guard';
import { guardOptionalMenu, type OptionalMenuState } from '../game/practice/optional-menu';
import { getDecision } from '../game/engine';
import type { Game } from '../game/types';
import { modelTable } from './model-context';
import { modelDecision } from './model-decision';
import { fail, type ModelResult, type ModelSeat } from './models';

export const DEFAULT_LOCAL_RL_URL = 'http://127.0.0.1:8788/decide';

export function localEndpointURL(raw: string): string {
  const input = (raw || DEFAULT_LOCAL_RL_URL).trim();
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    fail('请填写有效的本地推理地址（例如 http://127.0.0.1:8788/decide）。');
  }
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== 'http:' ||
    (host !== '127.0.0.1' && host !== 'localhost') ||
    url.username ||
    url.password
  ) {
    fail('自研本地模型仅允许连接本机 127.0.0.1 或 localhost HTTP 地址。');
  }
  const path = url.pathname.replace(/\/+$/, '');
  url.pathname = path.endsWith('/decide') ? path : path + '/decide';
  return url.href;
}

// Per-room anti-cancel-loop memory so greedy/low-temp ONNX never repeats a canceled play option
const cancelGuards = new Map<
  string,
  OptionalMenuState & { counter: number; turn: number; seat: number; handSig: string; lastPlayOpt: string | null; blocked: Set<string> }
>();

export function resetLocalRLGuards(): void {
  cancelGuards.clear();
}

/** A mobile skill can temporarily rename a physical card. Keep the policy on
 * the actual deck mode while retaining deck inference for historical rooms. */
export function localRLTable(g: Game, seat: number) {
  const table = modelTable(g, seat, false);
  if (g.mode === 'identity' && g.edition === 'mobile' && g.poolRevision === 2) {
    table.mode = g.mode;
  }
  return table;
}

export async function callLocalRL(
  seatCfg: ModelSeat,
  roomCode: string,
  g: Game,
  request: typeof fetch = fetch,
): Promise<ModelResult> {
  const d = g.decision;
  if (!d || !d.options.length) return { type: 'invalid' };
  if (d.options.length === 1) return { type: 'choice', choice: d.options[0].id };

  const guardKey = `${roomCode}:${d.seat}`;
  const p = g.players[d.seat];
  const handSig = p.hand.join(',') + '|' + p.equip.join(',');
  let guard = cancelGuards.get(guardKey);
  if (!guard || guard.counter > g.counter || guard.turn !== g.turns || guard.seat !== d.seat || guard.handSig !== handSig) {
    guard = { counter: g.counter, turn: g.turns, seat: d.seat, handSig, lastPlayOpt: null, blocked: new Set() };
    cancelGuards.set(guardKey, guard);
    if (cancelGuards.size > 200) cancelGuards.clear();
  }

  const dView = getDecision(g);
  if (!dView || !dView.options.length) return { type: 'invalid' };
  const table = localRLTable(g, d.seat);
  const decision = modelDecision(dView, table);
  const payload = { table, decision };
  const endpoint = seatCfg.endpoint || DEFAULT_LOCAL_RL_URL;
  try {
    const resp = await request(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return { type: 'pause', reason: `本地自研 AI 服务返回 HTTP ${resp.status}（请检查 ${endpoint}）` };
    }
    const data = (await resp.json()) as { choice?: string };
    let choice = typeof data?.choice === 'string' ? data.choice : '';
    if (g.decision !== d || !d.options.some((o) => o.id === choice)) return { type: 'invalid' };

    if (choice === 'undo') choice = guardAIOrdering(d.options.map((o) => o.id), choice);
    guard.counter = g.counter;
    choice = guardOptionalMenu(g, guard, choice);
    const isPlayMenu = d.options.some((o) => o.id === 'end');
    if (isPlayMenu) {
      if (choice !== 'end' && guard.blocked.has(choice)) {
        choice = 'end';
      }
      guard.lastPlayOpt = choice !== 'end' ? choice : null;
    } else if ((choice === 'cancel' || choice === 'pass' || choice === 'done') && guard.lastPlayOpt) {
      guard.blocked.add(guard.lastPlayOpt);
      guard.lastPlayOpt = null;
    }
    return { type: 'choice', choice };
  } catch (e) {
    if (e instanceof Error && /timeout|abort/i.test(e.name)) return { type: 'timeout' };
    return {
      type: 'pause',
      reason: `无法连接本地自研 AI 服务（${endpoint}）。请先启动 ink-sanguosha-ai 推理服务。`,
    };
  }
}
