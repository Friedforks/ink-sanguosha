import type { PublicEvent, PublicResolution } from '../../game/types'
import type { SeatStatus } from '../../game/status-types'
import type { Effort } from '../../lib/model-config'
import type { ChatMessage, ChatMember } from '../../lib/table-chat'
export type Card = { id: number; name: string; printedName?: string; suit: string; rank: number }
export type Player = {
  heroId?:string
  edition?:import('../../game/editions').Edition
  godZhaoyunEdition?: import('../../game/god-zhaoyun-version').GodZhaoyunEdition
  kingdom?: {edition?:import('../../game/editions').Edition;headId?:string;deputyId?:string;head:string|null;deputy:string|null;headShown:boolean;deputyShown:boolean}
  flipped?: boolean
  chained?: boolean
  skillState?: string[]
  statuses?: SeatStatus[]
  extraSkills?: string[]
  extraSkillSources?: Record<string,string>
  disabledSkills?: string[]
  silenced?: boolean
  seat: number
  name: string
  hero: string
  faction: string
  gender: string
  hp: number
  maxHp: number
  alive: boolean
  role?: string
  handCount: number
  hand?: Card[]
  equip: Card[]
  judge: Card[]
}
export type Seat = {
  trustee?:boolean
  index: number
  kind: 'human' | 'model' | 'empty'
  name: string
  ownerName?: string
  mine: boolean
  model?: string
  provider?: string
  endpoint?: string
  effort?: Effort
  calls?: number
  limit?: number
  needsKey?: boolean
  keepForRematch?: boolean
}
export type Decision = {
  id: string
  seat: number
  prompt: string
  multiCards?: import('../../game/multi-cards').MultiCards
  skillUI?: import('../../game/skill-ui').SkillDecisionUI
  options: {
    id: string
    label: string
    heroId?:string
    targetSeat?: number
    cardId?: number
    skillName?: string
  }[]
}
export type Game = {
  edition?:import('../../game/editions').Edition
  ruleVersion?:string
  competition?:ReturnType<typeof import('../../game/competition').competitionView>
  godZhaoyunEdition?: import('../../game/god-zhaoyun-version').GodZhaoyunEdition
  kingdomCandidates?: string[]
  mode?: import('../../game/room-rules').TableMode
  report?: import('../../game/match-report').FinalReport
  events?: PublicEvent[]
  reveals?: import('../../game/reveals').PublicReveal[]
  resolution?: PublicResolution | null
  resolutionStack?: PublicResolution[]
  tableOrder?: number[]
  players: Player[]
  active: number
  phase: string
  round: number
  log: string[]
  winner: string | null
  deckCount: number
  discardCount: number
  lastCard: Card | null
  lastPlay?: {
    seq: number
    from: number
    targets: number[]
    name: string
  } | null
}
export type Room = {
  hasRuleJournal?:boolean
  platformMatchId?:string
  dualCommand?:boolean
  controlledSeat?:number
  matchNumber?: number
  deathWatch?: import('../../lib/death-watch').DeathWatchView
  mode?: import('../../game/room-rules').TableMode
  emotes?: import('../../lib/table-emotes').TableEmote[]
  chat?: ChatMessage[]
  teamChat?:ChatMessage[]
  chatMembers?: ChatMember[]
  chatReplyPending?: boolean
  chatReplies?: { seq: number; seat: number; state: 'queued' | 'thinking' | 'failed'; reason?: string }[]
  agentVision?: 'seat' | 'omniscient'
  edition?:import('../../game/editions').Edition
  ruleset?: import('../../game/catalog').Ruleset
  draftMode?: import('../../game/room-rules').DraftMode
  roleCounts?: import('../../game/room-rules').RoleCounts
  decisionDeadline: number | null
  serverNow: number
  code: string
  size: number
  host: boolean
  me: string
  phase: 'lobby' | 'playing' | 'ended' | 'closed'
  pureAI: boolean
  paused: string | null
  seats: Seat[]
  game: Game | null
  decision: Decision | null
  pendingSeat: number | null
  modelPending?: boolean
  blockedSeat: number | null
  notice?: string
}
export type ApiFields = Record<string, string | number | boolean | undefined>
export type Action = (op: string, fields?: ApiFields) => Promise<boolean>
export type Dialog = {
  type:
    | 'create'
    | 'join'
    | 'rule'
    | 'hero'
    | 'model'
    | 'confirm'
    | 'player'
    | 'card'
  index?: number
  edition?:import('../../game/editions').Edition
  kingdomName?: string
  initial?: string
  op?: string
}
