import { frontierLocked, replacedNames, replacesLegacy } from "./expansions/frontier/roster"
import { frontier } from "./expansions/frontier"
import { cartAt,isProtected,preventCartExit,retired } from './expansions/frontier/north/siege'
import {councilGain,councilDiscard} from './expansions/mobile-council'
import {rememberHand,rememberLog,rememberPublic} from './match-memory';
import {secureRuleWord} from './rule-random';
import { identityHandLoss, identityDiscarded, identityEquipLoss } from './expansions/identity-mobile';
import { kingdomSkills } from './kingdoms';
import { scheduleKingdomSkill } from './kingdoms-generals';
import { cardMeta, identityHero, heroesForRuleset } from './catalog';
import type { DecisionSkillContext, Game, Option, PublicEvent, Task } from './types';
import {jilueSource,spendJilue} from './expansions/mountain-gods';
import { countOutcome } from './match-report';
import {isLockedIdentitySkill} from './expansions/mobile-breakthrough.ready';
import {breakthroughGain} from './expansions/mobile-breakthrough';
import {noteFazhengGain} from './expansions/limit-fame-support';

/** Public, monotonic event history for reconnect-safe table animation. */
export function emit(g: Game, data: Omit<PublicEvent, 'seq'>) {
  rememberPublic(g,data);
  countOutcome(g, data);spendJilue(g,data);
  const history = g.events ??= [];
  const seq=(history.at(-1)?.seq??0)+1;
  const event:PublicEvent={...data,seq,publicOrder:seq+(g.reveals?.at(-1)?.seq??0)};
  for(const key of Object.keys(event) as (keyof PublicEvent)[]){
    if(event[key]===undefined)delete event[key];
  }
  history.push(event);
  if (history.length > 48) history.splice(0, history.length - 48);
  for(const rule of frontier(g,'event'))rule.event?.(g,event)
}

export function random(g: Game): number {
  if(g.secureRandom) return secureRuleWord() / 4294967296;
  let x = g.rng;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  g.rng = x >>> 0;
  return g.rng / 4294967296;
}

export function shuffled<T>(g: Game, items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random(g) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function log(g: Game, text: string) {
  rememberLog(g,text);
  g.log.push(text);
  if (g.log.length > 100) g.log.splice(0, g.log.length - 100);
}

export function push(g: Game, ...tasks: Task[]) {
  for (let i = tasks.length - 1; i >= 0; i--) g.stack.push(tasks[i]);
}

// Losing the last point of maximum health causes death directly. This is not
// an ordinary dying window, even for a character who can survive at zero HP.
export function reduceMaxHp(g: Game, seat: number, amount = 1): boolean {
  const p = g.players[seat];
  if (!p.alive || p.maxHp <= 0) return false;
  if (amount <= 0) return true;
  p.maxHp = Math.max(0, p.maxHp - amount);
  p.hp = Math.min(p.hp, p.maxHp);
  if (p.maxHp > 0) return true;
  push(g, { k: 'forestDeath', to: seat, from: null, direct: true });
  return false;
}

export function opt(id: string, label: string, ...next: Task[]): Option {
  return { id, label, next };
}

export function ask(g: Game, seat: number, prompt: string, options: Option[], skillContext?:DecisionSkillContext) {
  if (!options.length || g.decision) throw new Error('决策状态无效');
  g.decision = { id: String(++g.counter), seat, prompt, options, ...(skillContext?{skillContext}:{}) };
}

export { swapSeats, nextSeat, seatAt } from './seat-order'

export function order(g: Game, start: number): number[] {
  const n = g.players.length;
  const out:number[]=[]
  const first=g.tableOrder?g.tableOrder.indexOf((start+n)%n):start
  for(let i=0;i<n;i++){
    const pos=(first+i+n)%n,seat=g.tableOrder?g.tableOrder[pos]:pos
    if(g.players[seat].alive)out.push(seat)
  }
  return out
}

/** Printed skills keep priority over a same-named temporary grant. */
export function skillSourceId(g:Game,seat:number,name:string):string|undefined {
  const p=g.players[seat]
  if (!p || p.kingdom || g.edition!=='mobile') return
  const printed=identityHero(p.hero,g.edition,p.heroId)
  if (printed?.skills.some(s=>s.name===name)) return printed.heroId
  if (p.flags.mouFate==='success'&&['观星','空城'].includes(name))return 'mobile:identity:571'
  if (p.heroId==='mobile:identity:615'&&(name==='狂骨'||p.flags.shiFate==='failed'&&name==='困奋'))return p.heroId
  if (p.flags.gainedSkills?.includes(name)) return p.flags.frSources?.[name]
  if (p.flags.avatarSkill===name && p.flags.avatarHero) {
    const avatar=identityHero(p.flags.avatarHero,g.edition,p.flags.avatarHeroId)
    if (avatar?.skills.some(s=>s.name===name)) return avatar.heroId
  }
  if (g.active===seat && g.turn.granted?.includes(name)) return g.turn.grantedSources?.[name]
}

// Derivation avoids permanently adding or removing a skill owned through another source.
export const baobianSkills = (hp:number) => [
  ...(hp<=3?['挑衅']:[]), ...(hp<=2?['咆哮']:[]), ...(hp===1?['神速']:[]),
]

/** Publicly announced changes to a general's abilities. Never includes an unused incarnation. */
const brocade=['马术','英姿','短兵','奋威']
function brocadeSkills(g:Game,seat:number){
  return brocade.slice(0,new Set(g.players[seat].equip.map(id=>g.cards[id].suit)).size)
}
function silencedByTieqi(g:Game,seat:number,name:string){
  if(!g.turn.btSilenced?.[seat]&&!g.players[seat]?.flags.farThunderSeal)return false
  const p=g.players[seat]
  return !frontierLocked(p.hero,name)&&!isLockedIdentitySkill(p.hero,name,p.flags.fengliang)
}
export function skillChanges(g: Game, seat: number) {
  const p=g.players[seat], flags=p.flags
  const printed=p.kingdom?kingdomSkills(p).map(s=>s.name):(g.edition==='mobile'?identityHero(p.hero,g.edition,p.heroId):heroesForRuleset(g.ruleset).find(h=>h.name===p.hero))?.skills.map(s=>s.name)??[]
  const extraSkills=[...new Set<string>([
    ...(skill(g,seat,'豹变')?baobianSkills(p.hp):[]),
    ...(skill(g,seat,'玲珑')?['奇才','八阵']:[]),
    ...(p.equip.length&&skill(g,seat,'谦冲')?(p.equip.every(id=>red(g,id,seat))?['明哲']:p.equip.every(id=>!red(g,id,seat))?['帷幕']:[]):[]),
    ...(skill(g,seat,'绮胄')?brocadeSkills(g,seat):[]),
    ...(p.heroId==='mobile:identity:615'?['狂骨']:[]),
    ...(flags.gainedSkills??[]), ...(flags.avatarSkill?[flags.avatarSkill]:[]),
    ...(flags.lingrenGrant?['奸雄','行殇']:[]),
    ...(flags.hongju?['清侧']:[]), ...(flags.poshi?['怀柔']:[]),
    ...(seat===g.active?g.turn.granted??[]:[]),
  ])].filter(name=>!printed.includes(name))
  const extraSkillSources: Record<string,string> = {}
  for (const name of extraSkills) {
    const id=p.kingdom&&name==='英姿'&&g.turn.kg24Soul===seat?'mobile:kingdoms:54':skillSourceId(g,seat,name)
    if (id) extraSkillSources[name]=id
  }
  const disabledSkills=[...new Set<string>([
    ...(g.active===seat && g.turn.jieJiuchiSafe && (printed.includes('崩坏')||extraSkills.includes('崩坏')) ? ['崩坏'] : []),
    ...(flags.lostSkills??[]), ...(flags.stolenSilence??[]), ...(flags.poshi?['决堰']:[]), ...(flags.fameXingxue?['宴诛']:[]),
    ...(flags.mouFate==='success'?['火计','看破']:[]),
    ...(flags.shiFate==='failed'?['壮誓']:[]),
    ...(p.heroId==='mobile:identity:621'&&!flags.gainedSkills?.includes('佛宗')?['佛宗']:[]),
    ...(p.heroId==='mobile:identity:645'&&!flags.shenpeiSpent?['回天']:[]),
    ...(flags.fanxiang?['良助']:[]),
    ...(g.active===seat && g.turn.duwuDisabled ? ['黩武'] : []),
    ...(g.active===seat && g.turn.fameZhanjueLocked ? ['战绝'] : []),
    ...(flags.silenced?[...printed,...extraSkills]:[]),
    ...(flags.northBans?.失效!=null?[...printed,...extraSkills].filter(name=>!steadfast(g,seat,name)):[]),
    ...(flags.westGrudge&&p.hp===1?[...printed,...extraSkills].filter(name=>name!=='缠怨'):[]),
    ...(g.turn.btSilenced?.[seat]||flags.farThunderSeal?[...printed,...extraSkills].filter(name=>silencedByTieqi(g,seat,name)):[]),
  ])]
  return {...(extraSkills.length?{extraSkills}:{}),...(Object.keys(extraSkillSources).length?{extraSkillSources}:{}),...(disabledSkills.length?{disabledSkills}:{})}
}
function steadfast(g:Game,seat:number,name:string){
  const p=g.players[seat]
  if(skillSourceId(g,seat,name)==='mobile:identity:584')return true
  return identityHero(p.hero,g.edition,p.heroId)?.skills.some(s=>s.name===name&&s.description.includes('持恒技'))
}
export function skill(g: Game, seat: number, name: string, includeReplacements=false): boolean {
  if(!includeReplacements&&g.edition==='mobile'&&replacedNames.has(name)&&replacesLegacy(skillSourceId(g,seat,name),name))return false;
  const p=g.players[seat]
  if(!p?.alive||p.flags.silenced||p.flags.lostSkills?.includes(name)||p.flags.stolenSilence?.includes(name))return false
  if(p.flags.northBans?.失效!=null&&!steadfast(g,seat,name))return false
  if(p.flags.westGrudge&&p.hp===1&&name!=='缠怨')return false
  // A locked source can still grant an ordinary skill. Check the granted skill itself first.
  if(silencedByTieqi(g,seat,name))return false
  if((name==='奇才'||name==='八阵')&&g.edition==='mobile'&&skill(g,seat,'玲珑'))return true
  if(name==='崩坏' && g.active===seat && g.turn.jieJiuchiSafe)return false;
  if(g.edition==='mobile'&&(name==='帷幕'||name==='明哲')&&p?.equip.length&&skill(g,seat,'谦冲')&&
      p.equip.every(id=>red(g,id,seat)===(name==='明哲')))return true
  if(g.edition==='mobile'&&p?.equip.length&&brocade.includes(name)&&skill(g,seat,'绮胄')&&brocadeSkills(g,seat).includes(name))return true
  if(p?.flags.mouFate==='success'&&(name==='火计'||name==='看破')||p?.flags.shiFate==='failed'&&name==='壮誓')return false
  if(name==='狂骨'&&p.heroId==='mobile:identity:615')return true
  if(name==='佛宗'&&p.heroId==='mobile:identity:621'&&!p.flags.gainedSkills?.includes(name))return false
  if(name==='回天'&&!p?.flags.shenpeiSpent)return false;
  if(name==='宴诛'&&p?.flags.fameXingxue)return false;
  if(name==='良助'&&p?.flags.fanxiang)return false;
  if((name==='奸雄'||name==='行殇')&&p.flags.lingrenGrant)return true;
  if(name==='黩武'&&g.active===seat&&g.turn.duwuDisabled)return false;
  if(name==='战绝'&&g.active===seat&&g.turn.fameZhanjueLocked)return false;
  if(p.kingdom) return (!g.turn.orderSilent?.[seat]||kingdomSkills(p).some(s=>s.name===name&&s.description.includes('锁定技')))&&
    (kingdomSkills(p).some(s=>s.name===name)||!!p.flags.gainedSkills?.includes(name)||!!(g.active===seat&&g.turn.granted?.includes(name)));
  if (g.edition==='mobile' && (name==='挑衅'||name==='咆哮'||name==='神速') &&
      baobianSkills(p.hp).includes(name) && skill(g,seat,'豹变')) return true
  return !(p.flags.poshi&&name==='决堰') && (p.flags.hongju&&name==='清侧'||p.flags.poshi&&name==='怀柔'||jilueSource(g,seat,name)||g.active===seat&&g.turn.granted?.includes(name) || p.flags.avatarSkill===name || !!p.flags.gainedSkills?.includes(name) || !!(g.edition==='mobile'?identityHero(p.hero,g.edition,p.heroId):heroesForRuleset(g.ruleset).find(h=>h.name===p.hero))?.skills.some(s => s.name === name))
    && (!['若愚','制霸','立军','伪帝','护驾','激将','救援','血裔','颂威','暴虐','黄天','兴衰','诏缚','勤王','归命','克昌'].includes(name) || p.role==='主公'||(name==='克昌'&&p.flags.farLevelOne)||p.flags.frLord||g.mode==='team3v3'&&(seat===1||seat===4));
}

export function label(g: Game, id: number): string {
  const c = g.cards[id];
  if(c.suit==='无花色')return c.name
  const rank = ({0:'—',1:'A',11:'J',12:'Q',13:'K'} as Record<number,string>)[c.rank] || c.rank;
  return c.name + '（' + c.suit + rank + '）';
}

export function effectiveSuit(g: Game, seat: number, id: number) {
  const override:Game['cards'][number]['suit']|undefined=g.turn?.judgeAs?.[id]
  if(override)return override
  const suit=g.cards[id].suit;
  if(g.edition==='mobile'&&(g.poolRevision===2||g.players[seat]?.kingdom)&&g.players[seat]?.equip.includes(id))return suit;
  return suit==='黑桃' && seat>=0 && skill(g,seat,'红颜') ? '红桃' : suit;
}
export function red(g: Game, id: number, asSeat?:number): boolean {
  if(g.turn?.judgeAs?.[id])return ['红桃','方块'].includes(g.turn.judgeAs[id])
  if(g.cards[id].suit!=='黑桃')return ['红桃','方块'].includes(g.cards[id].suit);
  const owner=asSeat??g.players.findIndex(p=>p.hand.includes(id)||p.equip.includes(id)||p.judge.includes(id));
  return effectiveSuit(g,owner,id)==='红桃';
}

/** A card has exactly one owner/zone. Moving the last hand card or equipment queues its trigger. */
export function remove(g: Game, id: number) {
  if(preventCartExit(g,id)||retired(g,id))return false
  for (let seat = 0; seat < g.players.length; seat++) {
    const p = g.players[seat];
    if(p.flags.ren===id){delete p.flags.ren;delete p.flags.renFaceDown;return;}
    if(p.flags.westPiles)for(const zone of Object.values(p.flags.westPiles) as number[][]){
      const index=zone.indexOf(id)
      if(index!==-1){zone.splice(index,1);return}
    }
    for (const zone of [p.hand, p.equip, p.judge, p.flags.windWounds??[],p.flags.fields??[],p.flags.mouFate==='success'?p.flags.stars??[]:[]]) {
      const idx = zone.indexOf(id);
      if (idx < 0) continue;
      zone.splice(idx, 1);
      if(zone===p.hand||zone===p.equip||zone===p.judge){
        for(const rule of frontier(g,'loss'))rule.loss?.(g,seat,id,zone===p.hand?'hand':zone===p.equip?'equip':'judge')
      }
      if(zone===p.hand && p.flags.fumanCards)delete p.flags.fumanCards[id];
      if(zone===p.hand){rememberHand(g,seat,[],[id]);identityHandLoss(g,seat);}
      if(zone===p.equip)identityEquipLoss(g,seat);
      if((zone===p.hand||zone===p.equip)&&skill(g,seat,'屯田')&&skillSourceId(g,seat,'屯田')==='mobile:identity:643'){
        if(!['杀','火杀','雷杀','南蛮入侵','万箭齐发','决斗','火攻','闪电'].includes(g.cards[id].name)&&
           !g.stack.slice(g.stack.findLastIndex(t=>!t.movementTrigger)+1).some(t=>t.k==='mobileShiCharge'&&t.seat===seat))
          push(g,{k:'mobileShiCharge',seat,movementTrigger:true})
      }else if((zone===p.hand||zone===p.equip)&&seat!==g.active&&skill(g,seat,'屯田')&&!g.stack.slice(g.stack.findLastIndex(t=>!t.movementTrigger)+1).some(t=>t.k==='mountFarm'&&t.seat===seat))push(g,{k:'mountFarm',seat,movementTrigger:true});
      if (zone === p.judge && p.flags.indulgenceBy) delete p.flags.indulgenceBy[id];
      if(zone===p.hand&&p.hero==='界陆逊'){
        const key=g.turns+'/'+(g.turn.btStep??0);
        p.flags.btLossCount=p.flags.btLossKey===key?(p.flags.btLossCount??0)+1:1;
        p.flags.btLossKey=key;
      }
      if (zone === p.hand && !zone.length && skill(g,seat,'连营')) push(g,{k:'lianying',seat,btLost:p.flags.btLossCount});
      if (p.kingdom && zone === p.hand && !zone.length) scheduleKingdomSkill(g,seat,'死谏');
      if(zone===p.equip && p.kingdom){
        const step=g.turns+'/'+(g.turn.kgTaskSerial??0);
        if(g.edition==='mobile'||p.flags.kgEquipLossStep!==step){
          p.flags.kgEquipLossStep=step;
          scheduleKingdomSkill(g,seat,'枭姬');
        }
      }else if (zone === p.equip && skill(g,seat,'枭姬')) push(g,{k:'lostEquip',seat,card:id});
      if (zone===p.equip && p.alive && p.hp<p.maxHp && g.cards[id].name==='白银狮子' && !g.turn.noArmor?.includes(seat))
        push(g,{k:'cardEquipment',from:seat,name:'白银狮子'},{k:'heal',to:seat,from:seat,n:1});
      if (zone===p.equip && p.alive && g.cards[id].name==='照月狮子盔' && !g.turn.noArmor?.includes(seat))
        push(g,{k:'cardEquipment',from:seat,name:'照月狮子盔'},{k:'heal',to:seat,from:seat,n:1},{k:'draw',seat,n:2});
      return;
    }
  }
  for (const zone of [g.table,g.discard,g.pile]) {
    const idx = zone.indexOf(id);
    if (idx >= 0) { zone.splice(idx,1); return; }
  }
}

export function addToDiscard(g:Game,seat:number|undefined,...ids:number[]){
  if(g.players[0]?.flags.northCart||g.players[0]?.flags.northRemoved)ids=ids.filter(id=>!isProtected(g,id)&&!retired(g,id))
  if(g.turn.farTrapMoving)for(const id of ids)delete g.turn.farTrapMoving[id]
  g.discard.push(...ids)
  for(const id of ids)for(const rule of frontier(g,'inDiscard'))rule.inDiscard?.(g,seat,id)
}

export function discard(g: Game, id: number, reason: 'discard' | 'move' = 'discard') {
  if(preventCartExit(g,id)||retired(g,id))return
  const previous=g.players.find(p=>p.hand.includes(id)||p.equip.includes(id)||p.judge.includes(id)||p.flags.ren===id||p.flags.fields?.includes(id)||p.flags.windWounds?.includes(id));
  if(reason==='discard'&&previous&&(previous.hand.includes(id)||previous.equip.includes(id)))councilDiscard(g,g.players.indexOf(previous),id)
  const mayGift=previous?.kingdom && reason==='discard' && (previous.hand.includes(id)||previous.equip.includes(id));
  if(previous)log(g,previous.name+' 弃置 '+label(g,id)+'。');
  if(g.edition==='mobile'&&reason==='discard'&&g.phase==='弃牌阶段'&&previous===g.players[g.active]&&
     (previous.hand.includes(id)||previous.equip.includes(id)))g.turn.activeDiscarded=true
  if(reason==='discard'&&g.phase==='弃牌阶段'&&previous?.hero==='界凌统'&&previous===g.players[g.active]&&
     (previous.hand.includes(id)||previous.equip.includes(id)))g.turn.whirlDiscards=(g.turn.whirlDiscards??0)+1;
  if(g.phase==='弃牌阶段'&&g.players.some(p=>p.hand.includes(id)||p.equip.includes(id)||p.judge.includes(id))) {
    (g.turn.allPhaseDiscards??=[]).push(id);
  }
  remove(g,id);
  addToDiscard(g,previous?g.players.indexOf(previous):undefined,id);
  if(mayGift)scheduleKingdomSkill(g,g.players.indexOf(previous!),'礼让',{card:id});
  if(reason==='discard'){
    const seat=previous?g.players.indexOf(previous):undefined
    identityDiscarded(g,id,seat)
    for(const rule of frontier(g,'discarded'))rule.discarded?.(g,seat,id)
  }
}

export function takeTop(g: Game,bottom=false): number | undefined {
  if (!g.pile.length && g.discard.length) {
    g.pile = shuffled(g,g.discard);
    g.discard = [];
    log(g,'弃牌堆重新洗入牌堆。');
  }
  return bottom?g.pile.shift():g.pile.pop();
}

// A moving 陷坚 is a basic card again between equipment loss and placement.
// Use its installed face, not that temporary original, for slot checks.
const equipmentTypes=new Set(['武器','防具','+1马','-1马','宝物'])
export function equipmentName(name:string){return equipmentTypes.has(cardMeta[name]?.type)}
function slotOf(g:Game,id:number){
  return cardMeta[g.turn.farTrapMoving?.[id]?.face??g.cards[id].name]?.type
}
export function canSwapEquipment(g:Game,a:number,b:number) {
  const fits=(from:number,to:number)=>g.players[from].equip.every(id=>
    !g.players[to].flags.closedSlots?.includes(slotOf(g,id)))
  return a!==b&&g.players[a]?.alive&&g.players[b]?.alive&&fits(a,b)&&fits(b,a)
}
/** Both sets leave before either arrives. Report only what actually moved. */
export function swapEquipment(g:Game,a:number,b:number) {
  if(!canSwapEquipment(g,a,b))return
  const left=g.players[a].equip.slice().filter(id=>remove(g,id)!==false)
  const right=g.players[b].equip.slice().filter(id=>remove(g,id)!==false)
  const fromB=addToEquip(g,a,...right)
  const fromA=addToEquip(g,b,...left)
  return {fromA,fromB}
}
// Placement follows physical removal. A stale choice cannot create a second
// occupant, or install equipment after its destination slot has closed.
export function addToEquip(g:Game, seat:number, ...ids:number[]) {
  const p=g.players[seat],placed:number[]=[]
  for(const id of ids){
    if(isProtected(g,id)||retired(g,id)||p.equip.includes(id))continue
    const type=slotOf(g,id)
    if(!equipmentTypes.has(type)||!p.alive||cartAt(g,seat)||p.flags.closedSlots?.includes(type)||p.equip.some(other=>slotOf(g,other)===type)){
      if(g.turn.farTrapMoving)delete g.turn.farTrapMoving[id]
      addToDiscard(g,seat,id)
      continue
    }
    p.equip.push(id);placed.push(id)
  }
  for(const id of placed)for(const rule of frontier(g,'equip'))rule.equip?.(g,seat,id)
  return placed
}

/** Record private movements when they happen, even when a later effect returns the same card. */
export function addToHand(g:Game, seat:number, ...ids:number[]) {
  if(g.players[0]?.flags.northCart||g.players[0]?.flags.northRemoved)ids=ids.filter(id=>!isProtected(g,id)&&!retired(g,id))
  if(!ids.length)return;
  if(g.turn.farTrapMoving)for(const id of ids)delete g.turn.farTrapMoving[id]
  g.players[seat].hand.push(...ids);
  rememberHand(g,seat,ids,[]);
  breakthroughGain(g,seat,ids);
  councilGain(g,seat,ids);
  for(const rule of frontier(g,'gain'))rule.gain?.(g,seat,ids)
}

/** Equipment and judging cards are already face-up, including when a skill takes one. */
export function moveToHand(g:Game, recipient:number, id:number) {
  const source=g.players.find(p=>p.equip.includes(id)||p.judge.includes(id));
  const donor=g.players[recipient].hero==='界法正'?g.players.findIndex(p=>p.hand.includes(id)||p.equip.includes(id)):-1;
  if(remove(g,id)===false)return
  addToHand(g,recipient,id);
  if(donor>=0)noteFazhengGain(g,recipient,donor,1);
  if(source)log(g,g.players[recipient].name+' 获得了'+source.name+'场上的 '+label(g,id)+'。');
}

export function draw(g: Game, seat: number, n: number): number[] {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const id = takeTop(g,skill(g,seat,'寸目'));
    if (id === undefined) break;
    ids.push(id);
  }
  if (ids.length) {
    addToHand(g,seat,...ids);
    log(g,g.players[seat].name+' 摸了 '+ids.length+' 张牌。');
    emit(g,{type:'draw',to:seat,label:'摸牌',amount:ids.length});
  }
  return ids;
}
