import { z } from 'zod'

const text=z.string().max(8000)
const n=z.number().int().safe()
const seat=n.min(0).max(7)
const review=z.object({version:z.literal('identity5-v2'),seat,turn:n.positive(),
  global:z.array(z.number()).length(40),seatInts:z.array(n.nonnegative()).length(72),
  seatFloats:z.array(z.number()).length(128),hand:z.array(n.nonnegative()).length(64),
  events:z.array(n.nonnegative()).length(288),omni:z.array(z.number()).length(96)})
export type ReviewObservation=z.infer<typeof review>
const card=z.object({id:n,name:text,suit:text,rank:n,printedName:text.optional()})
const cards=z.array(card).max(400)
const status=z.object({label:text,detail:text,value:z.union([n,text]).optional(),sourceSeat:seat.optional()})
const edition=z.enum(['mobile','classic']).optional()
const player=z.object({seat,name:text,hero:text,heroId:text.optional(),skillIds:z.array(text).optional(),faction:text,role:text.optional(),hp:n,maxHp:n,alive:z.boolean(),
  deployed:z.array(text).max(3).optional(),
  flipped:z.boolean().optional(),chained:z.boolean().optional(),handCount:n.nonnegative(),hand:cards.optional(),
  equip:cards,judge:cards,statuses:z.array(status).optional(),skills:z.array(text),piles:z.array(z.object({name:text,cards})).optional(),
  kingdom:z.object({edition,headId:text.optional(),deputyId:text.optional(),head:text.nullable(),deputy:text.nullable(),headShown:z.boolean(),deputyShown:z.boolean()}).optional()})
export const replayLine=z.object({kind:z.enum(['log','event','reveal','decision','hand','look','chat','emote']),text,
  seat:seat.optional(),target:seat.optional(),targets:z.array(seat).optional(),nature:text.optional(),
  action:text.optional(),label:text.optional(),amount:n.optional(),order:n.optional()})
const frame=z.object({rev:n.nonnegative(),at:n.nonnegative(),round:n,phase:text,active:seat,winner:text.nullable(),
  deckCount:n.nonnegative(),discardCount:n.nonnegative(),pending:seat.nullable(),players:z.array(player).min(2).max(8),
  tableOrder:z.array(seat).min(2).max(8).optional(),
  choice:z.object({prompt:text,options:z.array(text).max(1000),details:z.array(text).optional()}).optional(),
  zones:z.object({deck:cards,discard:cards,table:cards,removed:cards.optional(),mercy:cards.optional()}).optional(),
  last:card.nullable(),resolution:z.array(text),lines:z.array(replayLine),
  shown:z.array(z.object({title:text,step:text,cards,seat:seat.optional(),note:text.optional(),captions:z.array(text).optional()})),
  score:z.array(text).optional(),review:review.optional()})
const meta=z.object({edition,ruleVersion:text.optional(),code:z.string().regex(/^[A-Z2-9]{6}$/),match:n.positive(),mode:text,ruleset:text,draft:text,
  seasonPool:z.object({season:n.positive(),heroes:z.array(text).max(160)}).optional(),
  cardText:z.record(text,text).optional(),scope:z.enum(['public','full']),origin:z.enum(['start','partial']),complete:z.boolean()})
const replaySchema=z.object({format:z.literal('ink-sanguosha-replay'),version:z.literal(1),meta,frames:z.array(frame).min(1).max(100000)})
export type ReplayLine=z.infer<typeof replayLine>
export type ReplayFrame=z.infer<typeof frame>
export type ReplayMeta=z.infer<typeof meta>
export type ReplayFile=z.infer<typeof replaySchema>
export const replayByteLimit=96*1024*1024

export function parseReplay(input:unknown):ReplayFile {
  const result=replaySchema.safeParse(input)
  if (!result.success) throw new Error('无法识别回放，文件格式、版本或牌局数据有误。')
  const file=result.data
  const count=file.frames[0].players.length
  let last=-1
  for (const step of file.frames) {
    if((step.zones?.removed||step.zones?.mercy)&&(file.meta.scope!=='full'||!file.meta.complete))
      throw new Error('移出游戏的牌与仁区只在终局完整回放中提供。')
    if(step.review&&(file.meta.scope!=='full'||count<2||count>8||step.review.seat>=count))
      throw new Error('复盘采样不符合录像视角或席位。')
    if(step.tableOrder&&(step.tableOrder.length!==count||new Set(step.tableOrder).size!==count||step.tableOrder.some(s=>s>=count)))
      throw new Error('回放的座次排列无效。')
    if (step.rev<=last || step.players.length!==count || step.active>=count ||
        step.players.some((p,index)=>p.seat!==index) || (step.pending!==null && step.pending>=count))
      throw new Error('回放的席位或时间线不连续。')
    last=step.rev
  }
  return file
}

export function downloadReplay(file:ReplayFile) {
  const blob=new Blob([JSON.stringify(file)],{type:'application/json;charset=utf-8'})
  if (blob.size>replayByteLimit) throw new Error('回放超过本播放器支持的 96 MiB 文件上限。')
  const url=URL.createObjectURL(blob), a=document.createElement('a')
  a.href=url
  a.download='墨阵-'+file.meta.code+'-第'+file.meta.match+'局-'+(file.meta.scope==='full'?'全局':'公开')+'.sgsreplay.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1500)
}

