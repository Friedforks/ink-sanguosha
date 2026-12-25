import type { deck, Ruleset } from './catalog';

// A generated engine has no printed suit or rank. It never belongs to a physical deck.
export type Card = ((typeof deck)[number]|{name:string;suit:'无花色';rank:0}) & { id:number };
export type Task = { k: string; [key: string]: any };
export type Option = { id: string; label: string; next: Task[] };
export type DecisionSkillContext = { skill:string; selectedCards?:number[]; selectedSeats?:number[]; revealed?:number[] };
export type TargetResult = 'hit'|'dodged'|'answered'|'countered'|'resolved'|'prevented'|'skipped';
export interface ResolutionTarget {
  key:number; seat:number; originalSeat:number; state:'pending'|'active'|'done'|'skipped';
  result?:TargetResult; label?:string; resultSeat?:number; resultFrom?:number|null; counterSeats?:number[];
}
export interface PublicResolution {
  id:number; parentId:number|null; source:number|null; name:string; phase:'resolving'|'finished';
  targets:ResolutionTarget[]; order?:number[]; currentKey:number|null; currentTarget:number|null; secondary:number|null;
  responder:number|null; required:number; remaining:number; counter:{seat:number;depth:number}|null;
}
export type PublicEvent = {
  seq: number;
  /** Common order with public reveals. Older saved rows have only their stream-local seq. */
  publicOrder?: number;
  type: 'skill'|'damage'|'heal'|'draw'|'judge'|'dying'|'death'|'equip'|'card'|'status';
  from?: number;
  to?: number;
  label: string;
  amount?: number;
  nature?: 'fire'|'thunder';
  /** Seat taking the original linked hit. The responsible player remains in from. */
  chainOrigin?: number;
  playId?:number; stage?:'start'|'target'|'response'|'redirect'|'counter'|'result'|'finish';
  targetKey?:number; targets?:number[]; order?:number[]; previousTarget?:number; remaining?:number; counterDepth?:number; result?:TargetResult;
  /** Equipment counts leaving targets[0] and targets[1] on a public swap. */
  swapCounts?: [number,number];
};
export interface Player {
  heroId?:string;
  edition?:import('./editions').Edition;
  kingdom?: {edition?:import('./editions').Edition;head:string; deputy:string; headShown:boolean; deputyShown:boolean}
  name: string;
  hero: string;
  faction: string;
  gender: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  role: string;
  hand: number[];
  equip: number[];
  judge: number[];
  flags: Record<string, any>;
}
export interface Game {
  edition?:import('./editions').Edition;
  ruleVersion?:string;
  /** Missing means the original mobile room draw order. It does not change card rules. */
  poolRevision?: 1|2;
  seasonPool?:import('./ranked-pool').SeasonPool;
  competition?:import('./competition').Competition;
  godZhaoyunVersion?:import('./god-zhaoyun-version').GodZhaoyunVersion;
  mode?:import('./room-rules').TableMode;
  kingdomFirst?:number;
  kingdomFirstReveal?:boolean;
  memory?:import('./match-memory').MatchMemory;
  stats?: import('./match-report').MatchStats;
  ruleset?:Ruleset;
  draftMode?:import('./room-rules').DraftMode;
  players: Player[];
  tableOrder?: number[];
  cards: Card[];
  pile: number[];
  discard: number[];
  table: number[];
  stack: Task[];
  decision: { id: string; seat: number; prompt: string; options: Option[]; privateResponse?:boolean; timedResponse?:boolean; privateToActor?:boolean; skillContext?:DecisionSkillContext } | null;
  active: number;
  phase: string;
  round: number;
  turns: number;
  turn: Record<string, any>;
  counter: number;
  rng: number;
  secureRandom?: boolean;
  log: string[];
  winner: string | null;
  lastCard: number | null;
  events?: PublicEvent[];
  reveals?: import('./reveals').PublicReveal[];
  lastPlay?: {seq:number;from:number;targets:number[];name:string;playId?:number};
  playSerial?:number;
  resolutionStack?:PublicResolution[];
  lastResolution?:PublicResolution;
}
