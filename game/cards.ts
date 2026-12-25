import { addToEquip,equipmentName } from './shared'
import { isProtected,preventCartExit,retired } from './expansions/frontier/north/siege'
import { frontier, frontierBonus, frontierTarget } from "./expansions/frontier"
import {mou,oathUse,oathBudget,usableStars} from './expansions/mobile-oaths'
import {ambushWindow} from './expansions/mobile-ambush'
import {lingrenWindow} from './expansions/mobile-fortune'
import {benxi,limu} from './expansions/mobile-campaign'
import {jileiLocked} from './expansions/mobile-council'
import {reveal,revealUse} from './reveals';
import {mobileAidCard} from './expansions/mobile-aid';
import {pairedSlash,hasJieFuhun, nuzhanCost} from './expansions/mobile-awakenings';
import { fame2015CardSteps } from './expansions/fame-2015-court';
import { assaultIgnoresArmor, wineForbidden } from './expansions/limit-fame-warriors';
import {handleKingdomCard, isKingdomTrickTarget, kingdomAlly, kingdomSwordBonus, kingdomTrickEffect, resolveKingdomCounter} from './kingdoms-cards';
import { hiddenKingdomSlot, kingdomRangeOptions } from './kingdoms';
import { kingdomJizhi } from './kingdoms-timing';
import {disabled,legalThunderTarget,looseRange,committedThunder,noResponse} from './expansions/thunder';
import { cardMeta } from './catalog';
import { bluff } from './expansions/wind';
import { dragonNature } from './expansions/shadow-gods';
import {addToHand, effectiveSuit, skillSourceId } from './shared';
import {ruleFor,trickEligible,toggleChain} from './military';
import {slashNature} from './military-deck';
import {breakthroughRange} from './expansions/mobile-breakthrough';
import { currentPlay, demand, endCounter, openPlay, redirectTarget, startTarget, targetResult } from './resolution';
import { ask, discard, draw, emit, label, log, opt, order, nextSeat, push, random, red, remove, skill, takeTop } from './shared';
import type { Game, Option, Task } from './types';
import {shadowTarget,shadowUnlimited,shadowUse} from './expansions/shadow';
import {chongzhenSteps,longyinSteps} from './expansions/mobile-support';
import {mobileAssaultUse} from './expansions/mobile-assault';
import { countIndulgence,countControl } from './match-report';

function equipment(g: Game, seat: number, type: string, ignored: number[] = []) {
  return g.players[seat].equip.find(id => !ignored.includes(id) && cardMeta[g.cards[id].name].type === type);
}
function weapon(g: Game, seat: number, ignored: number[] = []) {
  const id = equipment(g, seat, '武器', ignored);
  return id === undefined ? '' : g.cards[id].name;
}
function rapidCrossbow(g:Game,seat:number,costs:number[]) {
  return ['诸葛连弩','元戎精械弩'].includes(weapon(g,seat,costs))
}
function hasEquipment(g: Game, seat: number, name: string) {
  return g.players[seat].equip.some(id => g.cards[id].name === name);
}
export function attackRange(g: Game, seat: number, ignored: number[] = []) {
  if(g.active===seat&&(g.turn.tianyi==='won'&&g.edition!=='mobile'||g.turn.mobileUnlimitedRange))return Infinity;
  return (cardMeta[weapon(g,seat,ignored)]?.range ?? 1) + kingdomSwordBonus(g,seat) + frontierBonus(g,'range',seat,ignored);
}
function seatDistance(g: Game, from: number, to: number, ignored: number[], includeSkill: boolean) {
  if (from === to) return 0;
  if (g.active===from && g.turn.fenxunTo===to && g.players[to]?.alive) return 1;
  const living = order(g, from), idx = living.indexOf(to);
  if (idx < 0) return Infinity;
  let d = Math.min(idx, living.length - idx);
  const shieldMount=equipment(g,to,'+1马')
  if (shieldMount!==undefined&&g.cards[shieldMount].name!=='陷坚·+1马') d++;
  if(skill(g,to,'飞影'))d++;
  const chargeMount=equipment(g,from,'-1马',ignored)
  if (chargeMount!==undefined&&g.cards[chargeMount].name!=='陷坚·-1马') d--;
  if (from===g.active&&g.turn.benxi)d-=g.turn.benxi;
  if (includeSkill && skill(g,from,'马术')) d--;
  if (includeSkill && skill(g,from,'千驹')) d-=Math.max(0,g.players[from].maxHp-g.players[from].hp);
  if(!g.players[from].kingdom&&skill(g,from,'义从')&&g.players[from].hp>2)d--;
  if(!g.players[to].kingdom&&skill(g,to,'义从')&&g.players[to].hp<=2)d++;
  if(includeSkill&&skill(g,from,'屯田'))d-=(g.players[from].flags.fields??[]).filter((id:number)=>!ignored.includes(id)).length;
  if(includeSkill)for(const rule of frontier(g,'distance'))d+=rule.distance?.(g,from,to,ignored)??0
  return Math.max(1,d);
}
export function distance(g:Game,from:number,to:number,ignored:number[]=[]) {
  return seatDistance(g,from,to,ignored,true);
}
function zhaofuSource(g:Game,from:number,to:number) {
  if (g.mode==='kingdoms' || g.players[from].faction!=='吴') return -1;
  return g.players.findIndex((p,seat)=>seat!==from && p.alive && skill(g,seat,'诏缚') && distance(g,seat,to)===1);
}
export function inAttackRange(g:Game,from:number,to:number,ignored:number[]=[]) {
  if (from===to || !g.players[from]?.alive || !g.players[to]?.alive) return false;
  if (distance(g,from,to,ignored) <= attackRange(g,from,ignored)) return true;
  return zhaofuSource(g,from,to)!==-1||frontier(g,'inRange').some(rule=>rule.inRange?.(g,from,to,ignored));
}
export function canSlash(g: Game, from: number, to: number, ignored: number[] = [], ignoreDistance = false) {
  if(g.players[from]?.flags.mobileGrain?.length&&skill(g,from,'屯储'))return false;
  return !frontierTarget(g,'prohibit',from,to,'杀',ignored) && legalThunderTarget(g,from,to,'杀') && shadowTarget(g,from,to) && from !== to && g.players[from]?.alive && g.players[to]?.alive &&
    !(skill(g,to,'空城') && !mou(g,to,'空城') && !g.players[to].kingdom && !g.players[to].hand.length) &&
    (ignoreDistance || frontierTarget(g,'freeRange',from,to,'杀',ignored) || oathBudget(g,from,'cards') || (g.active===from&&(g.turn.mobileLongSlash||g.turn.mobileDuelTarget===to||g.turn.tianyi==='won')) || breakthroughRange(g,from,ignored) || shadowUnlimited(g,from,ignored) || looseRange(g,from,to,ignored) || (ignored.length===1 && skill(g,from,'武神') && effectiveSuit(g,from,ignored[0])==='红桃' && g.players[from].hand.includes(ignored[0])) ||
      ((g.mode==='kingdoms'||g.mode==='team3v3'&&g.players[from].heroId==='mobile:kingdoms:2')&&g.edition==='mobile'&&ignored.length===1&&effectiveSuit(g,from,ignored[0])==='方块'&&skill(g,from,'武圣')) ||
      inAttackRange(g,from,to,ignored));
}
export function canDiscardZone(g:Game,by:number,to:number,id:number){
  if(by===to||g.edition!=='mobile'||!g.players[to]?.equip.includes(id))return true
  const type:string=ruleFor(g.cards[id].name)?.type
  return !['防具','宝物'].includes(type)||skillSourceId(g,to,'奇才')!=='mobile:identity:233'||!skill(g,to,'奇才')
}
const fields = (g: Game, seat: number) => [...g.players[seat].hand,...g.players[seat].equip,...g.players[seat].judge];
export function targets(g: Game, seat: number, name: string, costs: number[], ignoreRange=false) {
  return order(g,seat).filter(to => {
    const p=g.players[to];
    if(g.active===seat&&g.turn.mobileOnlySelf&&seat!==to)return false;
    if(name!=='杀'&&frontierTarget(g,'prohibit',seat,to,name,costs))return false;
    if(!shadowTarget(g,seat,to)||!trickEligible(g,to,name,costs)||!legalThunderTarget(g,seat,to,name))return false;
    if(name==='杀'&&g.turn.slashes>=(1+(g.turn.moreSlashes??0))&&g.turn.xiongluanTo!==undefined&&g.turn.xiongluanTo!==to&&!skill(g,seat,'咆哮')&&!rapidCrossbow(g,seat,costs))return false;
    if(name==='杀'&&g.active===seat&&g.turn.mobileDuelTarget!=null&&g.turn.slashes>=1+(g.turn.moreSlashes??0)&&!skill(g,seat,'咆哮')&&!rapidCrossbow(g,seat,costs)&&to!==g.turn.mobileDuelTarget)return false;
    switch(name) {
      case '美人计':return to!==seat&&p.hand.length>0&&p.gender==='男';
      case '笑里藏刀':return to!==seat;
      case '远交近攻': case '知己知彼': return isKingdomTrickTarget(g,seat,to,name);
      case '火攻':return p.hand.some(id=>to!==seat||!costs.includes(id));
      case '铁索连环':return true;
      case '兵粮寸断':return to!==seat&&!hasDelayed(g,to,name)&&(ignoreRange||frontierTarget(g,'freeRange',seat,to,name,costs)||oathBudget(g,seat,'cards')||limu(g,seat,to,costs)||g.active===seat&&g.turn.mobileDuelTarget===to||shadowUnlimited(g,seat,costs)||skill(g,seat,'奇才')||distance(g,seat,to,costs)<=(skill(g,seat,'断粮')&&skillSourceId(g,seat,'断粮')!=='mobile:identity:275'?2:1));
      case '杀': return canSlash(g,seat,to,costs);
      case '决斗': return to !== seat && !(skill(g,to,'空城') && !mou(g,to,'空城') && !p.kingdom && !p.hand.length);
      case '顺手牵羊': return to!==seat && !(!p.kingdom&&skill(g,to,'谦逊')&&p.hero!=='界陆逊') && fields(g,to).length>0 &&
        (ignoreRange||frontierTarget(g,'freeRange',seat,to,name,costs)||oathBudget(g,seat,'cards')||limu(g,seat,to,costs)||g.active===seat&&g.turn.mobileDuelTarget===to||shadowUnlimited(g,seat,costs)||looseRange(g,seat,to,costs) || skill(g,seat,'奇才') || distance(g,seat,to,costs)===1);
      case '过河拆桥': return to!==seat && fields(g,to).some(id=>canDiscardZone(g,seat,to,id));
      case '借刀杀人': return to!==seat && !!weapon(g,to) && order(g,to).some(other => canSlash(g,to,other));
      case '乐不思蜀': return to!==seat && !(!p.kingdom&&skill(g,to,'谦逊')&&p.hero!=='界陆逊') && !hasDelayed(g,to,name);
      default: return false;
    }
  });
}
function hasDelayed(g: Game, seat: number, name: string) {
  const p=g.players[seat];
  return p.judge.some(id => (p.flags.delayedAs?.[id] ?? g.cards[id].name) === name);
}
const targeted = ['美人计','笑里藏刀','杀','决斗','顺手牵羊','过河拆桥','借刀杀人','乐不思蜀','火攻','铁索连环','兵粮寸断','远交近攻','知己知彼'];
export function slashQuotaReached(g:Game,seat:number,costs:number[]){
  return !oathBudget(g,seat,'hp')&&g.turn.mobileDuelTarget==null&&!(g.players[seat].judge.length&&skill(g,seat,'立牧')&&order(g,seat).some(to=>limu(g,seat,to,costs)))&&!(g.active===seat&&g.turn.jieZongshiUnlimited)&&!shadowUnlimited(g,seat,costs)&&g.turn.slashes>=1+(g.turn.moreSlashes??0)+frontierBonus(g,'slashBonus',seat,costs)+(g.players[seat].flags.campOwner!=null?1:0) && g.turn.xiongluanTo===undefined && dragonNature(g,seat,costs)!=='thunder' && !(g.turn.tianyi==='won'&&!g.turn.tianyiBonusUsed) && !skill(g,seat,'咆哮') && !rapidCrossbow(g,seat,costs) && nuzhanCost(g,seat,costs)!=='trick'
}
export function playable(g: Game, seat:number, name:string, costs:number[]) {
  for(const rule of frontier(g,'blocked'))if(rule.blocked?.(g,seat,name,costs))return false;
  if(costs.some(id=>jileiLocked(g,seat,id)))return false;
  if(g.turn.btOath?.[seat]!==undefined&&costs.some(id=>g.players[seat].hand.includes(id)))return false;
  if(slashNature(name))name='杀';
  if(g.turn.wanglieStop || disabled(g,seat,cardMeta[name]?.type) || (name==='闪电'&&!legalThunderTarget(g,seat,seat,name))) return false;
  if (['无懈可击','无懈可击·国','闪'].includes(name)) return false;
  if(g.active===seat&&(g.turn.mobileNoSlash||g.turn.mobileUseNoSlash)&&name==='杀')return false;
  if(g.active===seat&&g.turn.mobileOnlySelf&&['万箭齐发','南蛮入侵','桃园结义','五谷丰登'].includes(name)&&order(g,seat).some(i=>i!==seat&&trickEligible(g,i,name,costs)&&shadowTarget(g,seat,i)))return false;
  if (name==='桃') return g.players[seat].hp < g.players[seat].maxHp;
  if (name==='闪电') return !frontierTarget(g,'prohibit',seat,seat,name,costs)&&!hasDelayed(g,seat,name)&&trickEligible(g,seat,name,costs);
  if(name==='酒')return !wineForbidden(g,seat)&&(!g.turn.wineUsed||oathBudget(g,seat,'hp')||shadowUnlimited(g,seat,costs)||frontier(g,'freeUse').some(r=>r.freeUse?.(g,seat,name,costs)));
  if(['南蛮入侵','万箭齐发','桃园结义','五谷丰登'].includes(name))return order(g,seat).some(i=>(i!==seat||name==='桃园结义'||name==='五谷丰登')&&trickEligible(g,i,name,costs)&&shadowTarget(g,seat,i));
  if (name==='杀' && (g.turn.tianyi==='lost'||(!frontier(g,'freeUse').some(r=>r.freeUse?.(g,seat,name,costs))&&slashQuotaReached(g,seat,costs)))) return false;
  return !targeted.includes(name) || targets(g,seat,name,costs).length>0;
}

function chainRecast(g:Game, seat:number, id:number, viaSkill:boolean) {
  // A club 知己知彼 already has its own native recast. Keep both declarations addressable.
  const key='recast:'+id+(viaSkill&&g.cards[id].name==='知己知彼'?':lianhuan':'');
  return opt(key,(viaSkill?'连环 · ':'')+'重铸 '+label(g,id),{
    k:'militaryRecast',seat,card:id,skill:viaSkill?'连环':undefined,
  });
}

export function cardOptions(g: Game, seat:number):Option[] {
  const p=g.players[seat], result:Option[]=[];
  function add(id:string, name:string, costs:number[], text:string, conversion?:string) {
    if(playable(g,seat,name,costs)) result.push(opt(id,text,{k:'cardSelect',from:seat,name,costs,chosen:[],conversion}));
  }
  for(const id of usableStars(g,seat))add('card:'+id,g.cards[id].name,[id],'星 · '+label(g,id))
  for(const id of p.hand) {
    if(g.cards[id].name==='愁醴'){add('card:'+id,'酒',[id],label(g,id)+' · 作为酒','愁醴');continue}
    const nature=dragonNature(g,seat,[id])
    if(nature){add('card:'+id,'杀',[id],'龙怒 · '+label(g,id)+' 作'+(nature==='fire'?'火杀':'雷杀'),'龙怒');continue}
    if(g.cards[id].name==='酒'&&skill(g,seat,'禁酒')){add('card:'+id,'杀',[id],'禁酒 · '+label(g,id)+' 作杀','禁酒');continue}
    if(g.cards[id].name==='闪'&&p.hp===1&&skill(g,seat,'矢志')){add('card:'+id,'杀',[id],'矢志 · '+label(g,id)+' 作杀','矢志');continue}
    const spirit=skill(g,seat,'武神')&&effectiveSuit(g,seat,id)==='红桃';
    add('card:'+id,spirit?'杀':g.cards[id].name,[id],(spirit?'武神 · 当杀使用 ':'')+label(g,id),spirit?'武神':undefined);
  }
  if(skill(g,seat,'急袭'))for(const id of p.flags.fields??[])add('jixi:'+id,'顺手牵羊',[id],'急袭 · '+label(g,id),'急袭');
  for(const id of p.hand){
    if(g.cards[id].name==='知己知彼')
      result.push(opt('recast:'+id,'重铸 '+label(g,id),{k:'kingdomRecast',seat,card:id}));
    if(skill(g,seat,'度势')&&(g.turn.dushi??0)<4&&red(g,id,seat))
      add('dushi:'+id,'以逸待劳',[id],'度势 · '+label(g,id)+' 作以逸待劳','度势');
    if(skill(g,seat,'火计')&&!mou(g,seat,'火计')&&red(g,id))add('huoji:'+id,'火攻',[id],'火计 · '+label(g,id)+' 作火攻','火计');
    const chainSkill=skill(g,seat,'连环')&&g.cards[id].suit==='梅花';
    if(chainSkill){
      add('lianhuan:'+id,'铁索连环',[id],'连环 · '+label(g,id)+' 作铁索连环','连环');
    }
    if(chainSkill || g.cards[id].name==='铁索连环')
      result.push(chainRecast(g,seat,id,g.cards[id].name!=='铁索连环'));
    if(skill(g,seat,'酒池')&&g.cards[id].suit==='黑桃')add('jiuchi:'+id,'酒',[id],'酒池 · '+label(g,id)+' 作酒','酒池');
  }
  if(skill(g,seat,'双雄')&&typeof g.turn.doubleRed==='boolean')for(const id of p.hand)
    if(red(g,id)!==g.turn.doubleRed)add('shuangxiong:'+id,'决斗',[id],'双雄 · '+label(g,id)+' 作决斗','双雄');
  for(const id of [...p.hand,...p.equip]) {
    const type=cardMeta[g.cards[id].name].type;
    if(skill(g,seat,'断粮')&&!red(g,id)&&type!=='锦囊'&&type!=='延时')add('duanliang:'+id,'兵粮寸断',[id],'断粮 · '+label(g,id)+' 作兵粮寸断','断粮');
    if(p.hero==='界卧龙诸葛亮'&&p.equip.includes(id)&&skill(g,seat,'火计')&&red(g,id))add('huoji:'+id,'火攻',[id],'火计 · '+label(g,id)+' 作火攻','火计');
    if(skill(g,seat,'武圣') && (!p.kingdom||g.edition==='mobile'||p.hand.includes(id)) && red(g,id) && g.cards[id].name!=='杀') add('wusheng:'+id,'杀',[id],'武圣 · '+label(g,id)+' 作杀','武圣');
    if(skill(g,seat,'龙胆') && g.cards[id].name==='闪') add('longdan:'+id,'杀',[id],'龙胆 · '+label(g,id)+' 作杀','龙胆');
    if(skill(g,seat,'奇袭') && !red(g,id) && g.cards[id].name!=='过河拆桥') add('qixi:'+id,'过河拆桥',[id],'奇袭 · '+label(g,id)+' 作过河拆桥','奇袭');
    if(skill(g,seat,'国色') && g.cards[id].suit==='方块' && !(p.hero==='界大乔'&&g.turn.btUsed?.国色)) add('guose:'+id,'乐不思蜀',[id],'国色 · '+label(g,id)+' 作乐不思蜀','国色');
  }
  const unlocked=p.hand.length>=2&&(weapon(g,seat)==='丈八蛇矛'||hasJieFuhun(g,seat))?pairedSlash(g,seat).length:0
  if(unlocked>=2 && hasJieFuhun(g,seat) && g.turn.btOath?.[seat]===undefined && playable(g,seat,'杀',[]))
    result.push(opt('skill:父魂','父魂 · 两张手牌作普通杀',{k:'mobileFuhun',seat}));
  if(weapon(g,seat)==='丈八蛇矛' && unlocked>=2 && playable(g,seat,'杀',[]))
    result.push(opt('spear','丈八蛇矛 · 两张手牌作杀',{k:'cardSpear',from:seat,costs:[]}));
  return result;
}
const shieldPass = () => opt('cancel','取消选择');
function seats(g:Game, ids:number[], fn:(seat:number)=>Task):Option[] {
  return ids.map(i=>opt('seat:'+i,g.players[i].name+' · '+g.players[i].hero,fn(i)));
}
function counter(g:Game, target:number, name:string, yes:Task[], no:Task[]=[],playId?:number,targetKey?:number) {
  return {k:'cardCounter',to:target,name,yes,no,queue:order(g,g.active),negated:false,playId,targetKey};
}
function cardSelect(g:Game,t:Task) {
  const printedNature=slashNature(t.name);
  if(printedNature)t={...t,name:'杀',nature:printedNature,declared:t.name};
  const {from,name,costs,chosen}=t, halberd=name==='杀' && weapon(g,from,costs)==='方天画戟' &&
    costs.length===1 && g.players[from].hand.length===1 && g.players[from].hand.includes(costs[0]);
  let moreTargets=0;
  for(const rule of frontier(g,'targetBonus'))moreTargets+=rule.targetBonus?.(g,from,name,costs)??0;
  const normalMax=moreTargets+(name==='铁索连环'?2:(halberd?3:1)+(name==='杀'&&benxi(g,from)?1:0)+(name==='杀'&&g.turn.tianyi==='won'?1:0)+(name==='杀'&&t.nature==='fire'&&skill(g,from,'疬火')?1:0));
  const shortRange=name==='杀'&&skill(g,from,'短兵');
  const max=normalMax+(shortRange?1:0);
  if(name==='借刀杀人' && chosen.length===1) {
    const valid=order(g,chosen[0]).filter(i=>canSlash(g,chosen[0],i));
    ask(g,from,'借刀杀人：指定持刀者攻击的角色', [...seats(g,valid,i=>({...t,k:'cardCommit',chosen:[...chosen,i]})),shieldPass()]);
    return;
  }
  const legal=targets(g,from,name,costs).filter(i=>!chosen.includes(i)&&(t.conversion!=='矫诏'||i!==from));
  const adjacentAlready=chosen.some((i:number)=>distance(g,from,i,costs)===1);
  if(name==='杀' && chosen.length===normalMax && !t.shortChecked && hiddenKingdomSlot(g,from,'短兵') &&
    legal.some(i=>adjacentAlready||distance(g,from,i,costs)===1)){
    push(g,{k:'kgTriggerWindow',seat:from,skills:['短兵']},{...t,shortChecked:true});return;
  }
  const valid=shortRange && chosen.length>=normalMax && !adjacentAlready ? legal.filter(i=>distance(g,from,i,costs)===1) : legal;
  const rangeOptions=chosen.length<max?kingdomRangeOptions(g,t,valid,()=>{
    const adjacent=chosen.some((i:number)=>distance(g,from,i,costs)===1);
    return targets(g,from,name,costs).filter(i=>!chosen.includes(i)&&
      (!shortRange||chosen.length<normalMax||adjacent||distance(g,from,i,costs)===1));
  }):[];
  if(!targeted.includes(name) || chosen.length>=max || (chosen.length>0&&!valid.length&&!rangeOptions.length)) {
    push(g,{...t,k:'cardCommit'});return;
  }
  const options=[...seats(g,valid,i=>({...t,chosen:[...chosen,i]})),...rangeOptions];
  if(name==='铁索连环' && !chosen.length && !t.windBluff && costs.length===1 && g.players[from].hand.includes(costs[0])) {
    const id=costs[0];
    if(!t.conversion && g.cards[id].name==='铁索连环')options.push(chainRecast(g,from,id,false));
    else if(t.conversion==='连环' && skill(g,from,'连环') && g.cards[id].suit==='梅花')options.push(chainRecast(g,from,id,true));
  }
  if(chosen.length) options.push(opt('confirm','确认这 '+chosen.length+' 个目标',{...t,k:'cardCommit'}));
  ask(g,from,name+'：选择'+(chosen.length?'额外':'')+'目标',[...options,shieldPass()],
    t.conversion?{skill:t.conversion,selectedCards:costs,selectedSeats:chosen}:undefined);
}
// Obtaining equipment may be prevented (siege engine), or turn the physical
// card back into a basic card (陷坚). Only use equipment actually in hand.
export function acquiredGear(g:Game,from:number,id:number):Task|undefined{
  const p=g.players[from],name=g.cards[id]?.name
  if(!p?.alive||!p.hand.includes(id)||!equipmentName(name)||!playable(g,from,name,[id]))return
  return {k:'cardCommit',from,name,costs:[id],chosen:[],acquiredGear:true}
}
function cardCommit(g:Game,t:Task) {
  if(t.costs?.some((id:number)=>isProtected(g,id)||retired(g,id)))return
  if(t.acquiredGear&&acquiredGear(g,t.from,t.costs[0])?.name!==t.name)return
  if(equipmentName(t.name)&&(t.costs.length!==1||g.cards[t.costs[0]]?.name!==t.name))return
  // A stale automatic equipment action in an older save might carry the
  // restored slash's name and no targets. Never dispatch it as equipment.
  if((t.name==='杀'||slashNature(t.name))&&!t.chosen.length&&!t.frontierTargets?.length)return
  if(t.windBluff){bluff(g,t.from,t.costs[0],t.declared??t.name,{...t,windBluff:false});return;}
  if(g.mode==='team3v3'&&['南蛮入侵','万箭齐发','桃园结义','五谷丰登'].includes(t.name)&&!t.aoeDirection){
    ask(g,t.from,t.name+' · 选择结算方向',['顺时针','逆时针'].map((direction,i)=>opt('direction:'+i,direction,{...t,aoeDirection:direction})));return;
  }
  if(t.name==='杀'&&!t.conversion&&fanChoice(g,t))return;
  const {from,name,costs,chosen}=t, type=ruleFor(name).type;
  let shownTargets:number[]=chosen.length?[...chosen]:[from];
  if(name==='以逸待劳')shownTargets=order(g,from).filter(i=>(i===from||kingdomAlly(g,from,i))&&trickEligible(g,i,name,costs));
  if(['南蛮入侵','万箭齐发','桃园结义','五谷丰登'].includes(name))
    shownTargets=order(g,from).filter(i=>(i!==from || name==='桃园结义' || name==='五谷丰登')&&trickEligible(g,i,name,costs)&&shadowTarget(g,from,i));
  if(t.aoeDirection==='逆时针'){
    const includingSource=shownTargets[0]===from;
    shownTargets=includingSource?[from,...shownTargets.slice(1).reverse()]:shownTargets.reverse();
  }
  if(name==='杀'||name==='铁索连环'||t.shiJixi)shownTargets=order(g,g.active).filter(i=>chosen.includes(i));
  // 借刀的第二次选择属于后续的杀。分离锦囊目标和桌面两段指向，
  // 防止巧说移除持刀者后，把被杀者当成需要交出武器的另一人。
  const borrowed=name==='借刀杀人'&&g.edition==='mobile'&&g.poolRevision===2
  if(t.frontierTargets)shownTargets=t.frontierTargets
  if(borrowed)shownTargets=shownTargets.filter(i=>i!==chosen[1])
  for(const rule of frontier(g,'changeTargets'))if(rule.changeTargets?.(g,t,shownTargets))return
  if(t.conversion==='度势')g.turn.dushi=(g.turn.dushi??0)+1;
  delete g.turn.failedJijiang;
  const first:number|undefined=chosen[0];
  if(t.conversion)emit(g,{type:'skill',from,to:first,label:t.conversion});
  if(name==='顺手牵羊' && first!==undefined && distance(g,from,first,costs)>1 && skill(g,from,'奇才'))
    emit(g,{type:'skill',from,to:first,label:'奇才'});
  if((name==='杀' || name==='顺手牵羊') && (skill(g,from,'马术') || skill(g,from,'千驹'))) {
    const limit=name==='杀'?attackRange(g,from,costs):1;
    const longTarget=chosen.find((to:number)=>seatDistance(g,from,to,costs,false)>limit && distance(g,from,to,costs)<=limit);
    if(longTarget!==undefined)emit(g,{type:'skill',from,to:longTarget,label:skill(g,from,'马术')?'马术':'千驹'});
  }
  if(name==='杀' && g.players[from].faction==='吴') for(const to of chosen) {
    if(distance(g,from,to,costs)<=attackRange(g,from,costs))continue;
    const lord=zhaofuSource(g,from,to);
    if(lord!==-1)emit(g,{type:'skill',from:lord,to,label:'诏缚'});
  }
  if(name==='杀' && g.turn.slashes>=1 && skill(g,from,'咆哮'))
    emit(g,{type:'skill',from,to:first,label:'咆哮'});
  else if(name==='杀' && g.turn.slashes>=1 && rapidCrossbow(g,from,costs))
    emit(g,{type:'equip',from,to:first,label:weapon(g,from,costs)});
  if(name==='杀' && !t.conversion && costs.length===2 && weapon(g,from)==='丈八蛇矛')emit(g,{type:'equip',from,to:first,label:'丈八蛇矛'});
  if(name==='杀' && chosen.length>1&&weapon(g,from,costs)==='方天画戟'&&costs.length===1&&g.players[from].hand.length===1)emit(g,{type:'equip',from,label:'方天画戟'});
  const nature=t.nature??(name==='杀'?dragonNature(g,from,costs):undefined);
  const title=nature==='fire'&&name==='杀'?'火杀':nature==='thunder'&&name==='杀'?'雷杀':name;
  const displayed=borrowed&&shownTargets.length?[...shownTargets,chosen[1]]:shownTargets;
  const playId=openPlay(g,from,title,displayed,name==='借刀杀人'?chosen[1]:null);
  const base={from,name,card:costs[0],physicals:costs,black:costs.length>0&&costs.every((id:number)=>!red(g,id)),playId,nature};
  const invasionSource=name==='南蛮入侵'?(order(g,g.active).find(i=>skill(g,i,'祸首'))??from):from;
  const shadow=shadowUse(g,from,name,shownTargets,costs);
  const steps:Task[]=[...shadow.before];
  for(const rule of frontier(g,'use'))rule.use?.(g,{from,name,targets:shownTargets,ids:costs,playId,nature,conversion:t.conversion},steps,shadow.after)
  steps.push(...mobileAidCard(g,from,title,costs));
  lingrenWindow(g,from,name,shownTargets,playId,steps)
  if((name==='南蛮入侵'||name==='万箭齐发')&&g.players[from].hp<g.round&&skill(g,from,'悍勇'))
    steps.push({k:'mobileHanyong',seat:from,name,playId});
  steps.push(...mobileAssaultUse(g,from,name,shownTargets,playId));
  if(t.conversion==='龙胆')steps.push(...chongzhenSteps(g,from,shownTargets));
  if(g.mode!=='kingdoms')steps.push(...fame2015CardSteps(g,t,playId,shownTargets));
  // 借刀杀人 designates one trick target; the second choice belongs to the requested Slash.
  // In national war 甘宁's 奋威 only grants fish on reveal. The identity
  // limited skill and its task dispatcher do not exist in that ruleset.
  if(g.mode!=='kingdoms'&&type==='锦囊'&&name!=='借刀杀人'&&shownTargets.length>1){
    for(const seat of shownTargets)if(skill(g,seat,'啖酪'))steps.push({k:'mobileDanlao',seat,playId})
    for(const seat of order(g,g.active))if(g.players[seat].heroId!=='mobile:kingdoms:9'&&skill(g,seat,'奋威')&&!g.players[seat].flags.btFenwei)
      steps.push({k:'btFenwei',seat,id:playId,targets:shownTargets,picks:[]});
  }
  if(type==='锦囊'&&skill(g,from,'无谋'))steps.push({k:'godsRash',seat:from});
  if(name==='决斗'||(name==='杀'&&costs.length&&costs.every((id:number)=>red(g,id,from)))){
    for(const seat of new Set<number>([from,...shownTargets]))if(skill(g,seat,'激昂'))steps.push({k:'mountPassion',seat});
  }
  if((g.players[from].kingdom||g.mode==='team3v3'&&g.players[from].heroId==='mobile:kingdoms:7'?kingdomJizhi(g,t):type==='锦囊') && skill(g,from,'集智')) steps.push({k:'cardJizhi',seat:from});
  const effectStart=steps.length
  if(name==='杀') {
    const hadTianyi=!!g.turn.tianyiBonusUsed;
    const nuzhan=nuzhanCost(g,from,costs)==='trick';
    const free=t.freeSlash||nuzhan||oathBudget(g,from,'hp')||frontier(g,'freeSlash').some(rule=>rule.freeSlash?.(g,from,costs));
    if(nuzhan)emit(g,{type:'skill',from,label:'怒斩'});
    if(!free){
      if(g.turn.slashes>=1&&g.turn.tianyi==='won'&&!rapidCrossbow(g,from,costs))g.turn.tianyiBonusUsed=true;
      g.turn.slashes=(g.turn.slashes??0)+1;
    }
    g.turn.usedSlashDuringPlay=true;
    steps.push(...longyinSteps(g,from,costs,playId,!free,!hadTianyi&&g.turn.tianyiBonusUsed));
    steps.push({k:'cardSlashGroup',...base,targets:t.frontierTargets??chosen,...slashBonuses(g,from),soulBonus:t.soulBonus,fuhunSlash:t.conversion==='父魂'});
  } else if(name==='桃'){
    for(const [targetKey,to] of shownTargets.entries()){
    const heal={k:'heal',from,to,n:1+(t.soulBonus??0),playId,targetKey}
    steps.push(g.edition==='mobile'&&g.players[from].faction==='吴'&&g.players.some(p=>p.heroId==='mobile:identity:235')?{k:'mobileJiuyuan',seat:from,heal}:heal)
    }
  }
  else if(name==='酒'){
    if(from===g.active&&!oathBudget(g,from,'hp'))g.turn.wineUsed=true;
    for(const who of shownTargets){
      if(who===g.active)g.turn.wine=(g.turn.wine??0)+1;
      else (g.turn.zhiyiWine??={})[who]=1;
    }
    steps.push({k:'message',text:g.players[from].name+' 饮酒，下一张杀的伤害增加1。'});
  }
  else if(type==='延时') {
    const effect={k:'cardInstallDelayed',...base,to:name==='闪电'?from:chosen[0],targetKey:0}
    steps.push(g.mode==='kingdoms'?{...effect,k:'kgTrickTarget',effect}:effect)
  }
  else if(equipmentName(name))steps.push({k:'cardEquip',...base,targetKey:0});
  else if(type==='锦囊'){
    let affected:number[]=chosen.length?(name==='铁索连环'||t.shiJixi?order(g,g.active).filter(i=>chosen.includes(i)):[chosen[0]]):[from];
    if(['万箭齐发','南蛮入侵','五谷丰登','桃园结义','以逸待劳'].includes(name))
      affected=shownTargets;
    if(borrowed||t.frontierTargets||chosen.length>1&&name!=='借刀杀人')affected=shownTargets
    if(name==='五谷丰登') steps.push({k:'cardHarvest',from,card:costs[0],count:affected.length});
    for(const [targetKey,to] of affected.entries()){
      if(name==='南蛮入侵'&&(skill(g,to,'祸首')||skill(g,to,'巨象'))){
        const s=skill(g,to,'祸首')?'祸首':'巨象';
        steps.push({k:'useTargetStart',playId,targetKey},{k:'skillEvent',seat:to,name:s},{k:'useTargetResult',playId,targetKey,to,result:'prevented',label:s+'免疫'});continue;
      }
      const effect=counter(g,to,name,[{k:'cardEffect',...base,to,invasionSource,second:chosen[1],targetKey}],[],playId,targetKey)
      steps.push({k:'useTargetStart',playId,targetKey},
        g.mode==='kingdoms'?{...base,k:'kgTrickTarget',to,targetKey,effect}:effect,
        {k:'useTargetResult',playId,targetKey,to,result:'resolved',label:'已生效'});
    }
    if(name==='五谷丰登') steps.push({k:'cardHarvestEnd',card:costs[0]});
    if(name==='以逸待劳') steps.push({k:'kingdomRestFinish',playId});
    if(name==='南蛮入侵')steps.push({k:'forestElephant',from,card:costs[0]});
  }
  oathUse(g,from,playId)
  if(g.edition==='mobile'&&g.mode!=='kingdoms'){
    steps.push(...ambushWindow(g,from,name,steps.splice(effectStart),name==='酒'?[{k:'mobileCancelWine',seat:from}]:[],playId))
  }
  steps.push(...costs.map((card:number)=>({k:'finishCard',card})),...shadow.after,{k:'shadowFinishResponse',seat:from,name,ids:costs});
  steps.push({k:'useFinish',playId});
  if(g.active===from&&skill(g,from,'应援'))steps.push({k:'mobileYingyuan',seat:from,name,ids:costs});
  if(t.conversion==='战绝')steps.push({k:'fameZhanjueEnd',seat:from,playId});
  push(g,...steps);
  for(const card of costs)if(remove(g,card)!==false)g.table.push(card)
  if(!t.alreadyRevealed)revealUse(g,'use',from,name,costs,t.conversion,base.nature);
  g.lastCard=costs[0]??null;
  announceCard(g,from,title,displayed);
  committedThunder(g,t,playId,shownTargets);
  log(g,g.players[from].name+' 使用了'+title+(costs.length?'〔'+costs.map((id:number)=>label(g,id)).join('、')+'〕':'')+(chosen.length?' → '+chosen.map((i:number)=>g.players[i].name).join('、'):'')+'。');
}

export function announceCard(g:Game,from:number,name:string,targets:number[]) {
  g.lastPlay={seq:(g.lastPlay?.seq??0)+1,from,targets:[...targets],name,playId:g.resolutionStack?.at(-1)?.id};
}

/** The option for an unknown hand card identifies a zone, never a card. */
function chooseFrom(g:Game,t:Task) {
  const p=g.players[t.to];
  if(!p.alive || !g.players[t.from]?.alive) return;
  if(t.name==='寒冰剑'&&t.batchRest?.length){
    const [id,...batchRest]=t.batchRest;
    if(id<0?p.hand.length:p.equip.includes(id)){
      push(g,{...t,k:'cardExtract',zone:id<0?'hand':'visible',picked:id<0?undefined:id,batchRest});return;
    }
  }
  const options:Option[]=[];
  if(p.hand.length) options.push(opt('hand','随机一张手牌',{...t,k:'cardExtract',zone:'hand'}));
  const visible=t.allowJudge?[...p.equip,...p.judge]:p.equip;
  for(const card of visible) {
    if(t.name!=='顺手牵羊'&&!t.take&&!canDiscardZone(g,t.from,t.to,card))continue;
    const delayed=p.judge.includes(card)?p.flags.delayedAs?.[card]:undefined;
    const shown=delayed && delayed!==g.cards[card].name?delayed+' · '+label(g,card):label(g,card);
    options.push(opt('visible:'+card,shown,{...t,k:'cardExtract',zone:'visible',picked:card}));
  }
  if(options.length) {
    if(t.name==='猛进')options.push(opt('pass','放弃猛进'));
    ask(g,t.from,t.name+'：选择'+p.name+'的一张牌',options,t.name==='猛进'?{skill:'猛进'}:undefined);
  }
}
function extract(g:Game,t:Task) {
  const p=g.players[t.to],id=t.zone==='hand'?p.hand[Math.floor(random(g)*p.hand.length)]:t.picked;
  if(id===undefined || !fields(g,t.to).includes(id)) return;
  if(t.name!=='顺手牵羊'&&!t.take&&!canDiscardZone(g,t.from,t.to,id))return;
  if(t.name==='猛进')emit(g,{type:'skill',from:t.from,to:t.to,label:'猛进'});
  if(t.more>1) push(g,{...t,k:'cardChooseFrom',more:t.more-1});
  if(preventCartExit(g,id)){
    targetResult(g,t.playId,t.targetKey,'prevented','大攻车抵消移出，扣除一点耐久')
    return
  }
  const hidden=p.hand.includes(id);
  if(p.judge.includes(id)) delete p.flags.delayedAs?.[id];
  if(t.name==='顺手牵羊'||t.take===true) {
    remove(g,id);addToHand(g,t.from,id);
    log(g,g.players[t.from].name+' 获得了'+p.name+'的'+(hidden?'一张手牌':label(g,id))+'。');
    targetResult(g,t.playId,t.targetKey,'resolved','被获得'+(hidden?'一张手牌':label(g,id)));
  } else {
    discard(g,id);
    targetResult(g,t.playId,t.targetKey,'resolved','被弃置'+label(g,id));
  }
}
function cardEffect(g:Game,t:Task) {
  const {from,to,name,card,playId,targetKey}=t;
  if(!g.players[to]?.alive) return;
  if(kingdomTrickEffect(g,t))return;
  switch(name) {
    case '火攻':push(g,{...t,k:'militaryReveal'});break;
    case '铁索连环':toggleChain(g,to);if(g.players[to].flags.chained)countControl(g,from,to,'chains');break;
    case '无中生有': {
      const n=draw(g,to,2).length;targetResult(g,playId,targetKey,'resolved','摸'+n+'张牌');break;
    }
    case '桃园结义': push(g,{k:'heal',from,to,n:1,playId,targetKey});break;
    case '决斗': push(g,{...t,k:'duel'});break;
    case '南蛮入侵':case '万箭齐发':
      if((hasEquipment(g,to,'藤甲')||hasEquipment(g,to,'桐油百韧甲'))&&!g.turn.noArmor?.includes(to)&&!assaultIgnoresArmor(g,from,to)){
        emit(g,{type:'equip',from:to,label:hasEquipment(g,to,'桐油百韧甲')?'桐油百韧甲':'藤甲'});
        targetResult(g,playId,targetKey,'prevented','藤甲免疫'+name);break;
      }
      demand(g,t,to,1,1);
      push(g,{k:'response',seat:to,from,name:name==='南蛮入侵'?'杀':'闪',prompt:'响应'+name,playId,targetKey,respondOnly:true,ignoreArmor:assaultIgnoresArmor(g,from,to),
        success:[{k:'useTargetResult',playId,targetKey,to,result:'answered',label:name==='南蛮入侵'?'打出杀':'打出闪'}],
        failure:[{k:'damage',from:name==='南蛮入侵'?t.invasionSource??from:from,to,n:g.turn.hanyong?.[playId]?2:1,card,physicals:t.physicals,name,playId,targetKey}]});break;
    case '过河拆桥':case '顺手牵羊':
      push(g,{...t,k:'cardChooseFrom',allowJudge:true,more:1});break;
    case '借刀杀人':
      if(g.players[t.second]?.alive && canSlash(g,to,t.second)){
        demand(g,t,to,1,1);
        push(g,{k:'response',name:'杀',seat:to,from,useSlashTo:t.second,fuqiSeats:g.turn.fuqi?.[playId],prompt:'借刀杀人：对'+g.players[t.second].name+'使用杀或交出武器',
          success:[{k:'cardFollowSlash',from:to,to:t.second,borrowId:playId}],failure:[{k:'cardSurrender',from:to,to:from,playId,targetKey}]});
      }
      else {
        if(g.players[t.second]?.alive && skill(g,t.second,'空城') && !mou(g,t.second,'空城') && !g.players[t.second].hand.length)
          emit(g,{type:'skill',from:t.second,label:'空城'});
        push(g,{k:'cardSurrender',from:to,to:from,playId,targetKey});
      }
      break;
    case '五谷丰登': {
      const pool:number[]=g.turn.harvest?.[card]??[];
      if(pool.length) ask(g,to,'五谷丰登：选择一张展示牌',pool.map(id=>opt('pick:'+id,label(g,id),{k:'cardHarvestPick',card,id,to,playId,targetKey})));
      break;
    }
  }
}
function passLightning(g:Game,seat:number,card:number) {
  const next=order(g,nextSeat(g,seat)).find(i=>!frontierTarget(g,'prohibit',seat,i,'闪电',[card])&&!hasDelayed(g,i,'闪电')&&trickEligible(g,i,'闪电',[card]));
  if(next===undefined){discard(g,card);return;}
  remove(g,card);g.players[next].judge.push(card);
  emit(g,{type:'status',from:seat,to:next,label:'闪电移入判定区'});
  log(g,'闪电移至'+g.players[next].name+'的判定区。');
}

function redirectTargets(g:Game,t:Task,cost:number) {
  return order(g,t.to).filter(i => i!==t.from && canSlash(g,t.to,i,[cost]));
}
/** Target transfer precedes target-specific judgments; all judgments precede the first dodge. */
function slashGroup(g:Game,t:Task) {
  const living=order(g,g.active);
  const targets:number[]=t.targets.filter((i:number)=>{
    if(g.players[i].kingdom&&skill(g,i,'空城')&&!g.players[i].hand.length){
      const key=currentPlay(g,t.playId)?.targets.find(r=>r.seat===i)?.key
      targetResult(g,t.playId,key,'prevented','空城取消目标',i)
      return false
    }
    return g.players[i]?.alive
  });
  if(!targets.length)return;
  const next={...t,k:'cardPrepareStrikes',targets:[...targets].sort((a,b)=>living.indexOf(a)-living.indexOf(b)),ready:[]};
  const to=targets.find(i=>skill(g,i,'流离'));
  if(to!==undefined && !t.redirected) {
    const redirect={...t,k:'cardRedirect',to};
    const costs=[...g.players[to].hand,...g.players[to].equip].filter(id=>!jileiLocked(g,to,id)&&redirectTargets(g,redirect,id).length);
    if(costs.length) {
      ask(g,to,'流离：弃一张牌将杀转移给其他角色',[
        ...costs.map(cost=>opt('liuli:'+cost,label(g,cost),{...redirect,cost})),
        opt('pass','放弃流离',next)],{skill:'流离'});
      return;
    }
  }
  push(g,next);
}
function prepareStrikes(g:Game,t:Task) {
  const {from,targets,ready}=t;
  if(ready.length===targets.length){
    const steps:Task[]=[];
    for(const strike of ready)steps.push(
      {k:'useTargetStart',playId:t.playId,targetKey:strike.targetKey},strike,
      {k:'useTargetResult',playId:t.playId,targetKey:strike.targetKey,to:strike.to,result:'resolved',label:'已结算'});
    push(g,...steps);return;
  }
  const to=targets[ready.length];
  const occurrence=targets.slice(0,ready.length).filter((seat:number)=>seat===to).length;
  const targetKey=currentPlay(g,t.playId)?.targets.filter(r=>r.seat===to)[occurrence]?.key;
  const roulin=(skill(g,from,'肉林')&&g.players[to].gender==='女')||(skill(g,to,'肉林')&&g.players[from].gender==='女');
  const strike={k:'cardSlashDefend',from,to,card:t.card,physicals:t.physicals,black:t.black,wine:t.wine??0,nature:t.nature,
    soulBonus:t.soulBonus,fuhunSlash:t.fuhunSlash,kannanBonus:t.kannanBonus,
    playId:t.playId,targetKey,
    requiredDodges:skill(g,from,'无双')||roulin?2:1,
    ignoreArmor:t.ignoreArmor||benxi(g,from)||g.turn.noArmor?.includes(to)||g.active===from&&g.turn.mobileDuelTarget===to||['青釭剑','七宝刀'].includes(weapon(g,from))};
  if(skill(g,from,'无双'))emit(g,{type:'skill',from,to,label:'无双'});
  if(roulin)emit(g,{type:'skill',from:skill(g,from,'肉林')?from:to,to:skill(g,from,'肉林')?to:from,label:'肉林'});
  const next={k:'cardPrepareOne',group:t,strike};
  if(g.active===from && g.phase==='出牌阶段' && skill(g,from,'烈弓') &&
    (g.players[to].hand.length>=Math.max(0,g.players[from].hp)||g.players[to].hand.length<=attackRange(g,from))){
    const bonus=g.mode==='kingdoms'&&g.edition==='mobile'&&g.players[to].hand.length>=g.players[from].hp&&g.players[to].hand.length<=attackRange(g,from)
    ask(g,from,'烈弓 · 令'+g.players[to].name+'不能出闪'+(bonus?'并增加一点伤害':'')+'？',[opt('invoke','发动烈弓',{k:'skillEvent',seat:from,to,name:'烈弓'},
      {...next,strike:{...strike,unavoidable:true,...(bonus?{soulBonus:(strike.soulBonus??0)+1}:{})}}),opt('pass','放弃发动',next)],{skill:'烈弓'});return;
  }
  if(skill(g,from,'铁骑')){
    if(g.players[from].hero==='界马超'){
      ask(g,from,'铁骑 · 封住非锁定技并进行判定？',[opt('invoke','发动铁骑',{k:'btIron',seat:from,to,next}),opt('pass','放弃发动',next)],{skill:'铁骑'});return;
    }
    ask(g,from,'是否对'+g.players[to].name+'发动铁骑进行判定？',[
      opt('invoke','发动铁骑',{k:'cardSkill',from,to,name:'铁骑'},{k:'judge',seat:from,then:{...next,k:'cardIronResult'}}),opt('pass','放弃铁骑',next)],{skill:'铁骑'});
  }else push(g,next);
}
function slashDefend(g:Game,t:Task) {
  const {from,to}=t;
  if(!g.players[to].alive) return;
  if(t.zhuanduiCanceled){targetResult(g,t.playId,t.targetKey,'prevented','专对令杀无效');return}
  if(!t.joyPaid&&skill(g,to,'享乐')){push(g,{...t,k:'mountJoy',resume:{...t,joyPaid:true}});return;}
  if(!t.nature&&!t.ignoreArmor&&(hasEquipment(g,to,'藤甲')||hasEquipment(g,to,'桐油百韧甲'))){
    emit(g,{type:'equip',from:to,label:hasEquipment(g,to,'桐油百韧甲')?'桐油百韧甲':'藤甲'});
    targetResult(g,t.playId,t.targetKey,'prevented','藤甲挡下普通杀');
    return;
  }
  const black=t.black ?? (t.card!==undefined && !red(g,t.card));
  const heart=t.card!=null&&(t.physicals?.length??1)===1&&effectiveSuit(g,from,t.card)==='红桃';
  if((black||heart)&&!t.ignoreArmor&&hasEquipment(g,to,'仁王金刚盾')){
    emit(g,{type:'equip',from:to,label:'仁王金刚盾'});
    targetResult(g,t.playId,t.targetKey,'prevented','仁王金刚盾令此杀无效');
    return;
  }
  if(black && !t.ignoreArmor && hasEquipment(g,to,'仁王盾')) {
    emit(g,{type:'equip',from:to,label:'仁王盾'});
    targetResult(g,t.playId,t.targetKey,'prevented','仁王盾挡下黑杀');
    log(g,g.players[to].name+' 的仁王盾挡下黑色的杀。');return;
  }
  const hit={...t,k:'cardSlashHit'};
  if(t.unavoidable) {push(g,hit);return;}
  const remaining=t.remaining??t.requiredDodges??(skill(g,from,'无双')?2:1);
  demand(g,t,to,t.requiredDodges??remaining,remaining);
  push(g,{k:'response',seat:to,from,name:'闪',ignoreArmor:t.ignoreArmor,
    playId:t.playId,targetKey:t.targetKey,
    prompt:'响应'+g.players[from].name+'的杀，还需'+remaining+'张闪',failure:[hit],
    success:[remaining>1?{...t,k:'cardSlashDefend',remaining:remaining-1}:{...t,k:'cardDodged'}]});
}
function slashHit(g:Game,t:Task) {
  const {from,to}=t, w=weapon(g,from), victim=g.players[to];
  if(!victim.alive) return;
  const blade=w==='古锭刀'&&!victim.hand.length;
  if(blade)emit(g,{type:'equip',from,to,label:'古锭刀'});
  const nuzhan=nuzhanCost(g,from,t.physicals??[])==='equip';
  if(nuzhan)emit(g,{type:'skill',from,to,label:'怒斩'});
  const damage={...t,k:'damage',name:'杀',n:1+(t.wine??0)+(t.kannanBonus??0)+(t.soulBonus??0)+(blade?1:0)+(nuzhan?1:0)};
  if(w==='寒冰剑' && victim.hand.length+victim.equip.length>0 && !t.iceDeclined) {
    ask(g,from,'寒冰剑：防止这次伤害，改为弃置目标两张牌？',[
      opt('hit','造成伤害',damage),
      opt('ice','发动寒冰剑',{k:'cardEquipment',from,to,name:'寒冰剑'},
        {k:'useTargetResult',to,playId:t.playId,targetKey:t.targetKey,result:'prevented',label:'寒冰剑防止伤害'},
        {k:'cardChooseFrom',from,to,name:'寒冰剑',allowJudge:false,more:2})]);
  } else if(w==='麒麟弓') {
    const mounts=victim.equip.filter(id=>cardMeta[g.cards[id].name].type.endsWith('马'));
    if(mounts.length) ask(g,from,'麒麟弓：选择弃置一匹坐骑',[
      ...mounts.map(id=>opt('horse:'+id,label(g,id),{k:'cardEquipment',from,to,name:'麒麟弓'},{k:'discard',card:id,bowFrom:from,bowTarget:to},damage)),opt('pass','保留坐骑',damage)]);
    else push(g,damage);
  } else push(g,damage);
}
function dodged(g:Game,t:Task) {
  const {from,to}=t,w=weapon(g,from);
  if(!t.checkedMengjin&&skill(g,from,'猛进')&&g.players[to].hand.length+g.players[to].equip.length){
    push(g,{k:'cardChooseFrom',from,to,name:'猛进',allowJudge:false},{...t,checkedMengjin:true});return;
  }
  const outcome={k:'useTargetResult',playId:t.playId,targetKey:t.targetKey,to,result:'dodged',label:'闪避'};
  if(w!=='贯石斧')targetResult(g,t.playId,t.targetKey,'dodged','闪避');
  else push(g,outcome);
  if(w==='青龙偃月刀' && canSlash(g,from,to,[],true)) {
    // Follow the dodging target after 流离 even beyond weapon range. 空城 still applies.
    push(g,{k:'response',name:'杀',seat:from,prompt:'青龙偃月刀：是否再对'+g.players[to].name+'使用杀？',
      success:[{k:'cardFollowSlash',from,to,via:'青龙偃月刀'}],failure:[]});
  } else if(w==='贯石斧') {
    const axe=equipment(g,from,'武器');
    const costs=[...g.players[from].hand,...g.players[from].equip].filter(id=>id!==axe&&!jileiLocked(g,from,id));
    if(costs.length>=2) push(g,{...t,k:'cardAxe',candidates:costs,selected:[]});
  }
}
function duel(g:Game,t:Task) {
  if(!g.players[t.to]?.alive || !g.players[t.from]?.alive)return;
  const need=t.remaining??(skill(g,t.from,'无双')?2:1);
  demand(g,t,t.to,skill(g,t.from,'无双')?2:1,need);
  if(t.remaining===undefined && need===2)emit(g,{type:'skill',from:t.from,to:t.to,label:'无双'});
  const damage={k:'damage',from:t.from,to:t.to,n:1,name:'决斗',card:t.card,physicals:t.physicals,playId:t.playId,targetKey:t.targetKey};
  const success=need>1?{...t,remaining:need-1}:{...t,from:t.to,to:t.from,remaining:undefined};
  push(g,{k:'response',name:'杀',seat:t.to,from:t.from,playId:t.playId,targetKey:t.targetKey,prompt:'决斗：向'+g.players[t.from].name+'打出'+need+'张杀',
    success:[success],failure:[damage]});
}

function fanChoice(g:Game,t:Task) {
  if(t.nature||t.fanChecked||weapon(g,t.from,t.costs)!=='朱雀羽扇')return false;
  const resume={...t,fanChecked:true};
  ask(g,t.from,'朱雀羽扇 · 这张杀以哪种属性使用？',[
    opt('fire','转为火杀',{k:'cardEquipment',from:t.from,name:'朱雀羽扇'},{...resume,nature:'fire'}),
    opt('normal','保留普通杀',resume),
  ]);
  return true;
}

// Commit once per use, before any response. All targets inherit the same bonus.
function slashBonuses(g:Game,from:number) {
  const wine=from===g.active?g.turn.wine??0:g.turn.zhiyiWine?.[from]??0;
  if(from===g.active)g.turn.wine=0;
  else delete g.turn.zhiyiWine?.[from];
  const flags=g.players[from].flags;
  if(!flags.kannanBonus)return {wine};
  const kannanBonus=flags.kannanBonus;
  delete flags.kannanBonus;
  delete flags.kannanSources;
  emit(g,{type:'status',from,label:'戡难 · 本次杀伤害+'+kannanBonus});
  return {wine,kannanBonus};
}

export function handleCard(g:Game,t:Task):boolean {
  if(handleKingdomCard(g,t))return true;
  switch(t.k) {
    case 'cardSpear': {
      const ids:number[]=t.costs;
      const options=pairedSlash(g,t.from,ids[0]).map(id=>{
        const costs=[...ids,id];
        return opt('spear:'+id,label(g,id),costs.length===2?{k:'cardSelect',from:t.from,name:'杀',costs,chosen:[]}:{...t,costs});
      });
      ask(g,t.from,'丈八蛇矛：选择第'+(ids.length+1)+'张手牌',[...options,shieldPass()]);
      break;
    }
    case 'cardSelect': cardSelect(g,t);break;
    case 'cardCommit': cardCommit(g,t);break;
    case 'cardEquip': {
      if(!equipmentName(t.name)||g.cards[t.card]?.name!==t.name||t.playId!=null&&!g.table.includes(t.card)){
        targetResult(g,t.playId,t.targetKey,'prevented','该装备已离开结算区')
        break
      }
      const type=cardMeta[t.name].type,old=equipment(g,t.from,type);
      if(disabled(g,t.from,type)){discard(g,t.card);break;}
      if(t.playId===undefined)revealUse(g,'use',t.from,t.name,[t.card],t.skill);
      if(old!==undefined) discard(g,old,'move');
      if(remove(g,t.card)===false||!addToEquip(g,t.from,t.card).length){
        targetResult(g,t.playId,t.targetKey,'prevented','未能置入装备区')
        break
      }
      emit(g,{type:'equip',from:t.from,to:t.from,label:t.name});
      targetResult(g,t.playId,t.targetKey,'resolved','装备'+t.name);break;
    }
    case 'cardInstallDelayed': {
      const p=g.players[t.to];
      if(!p.alive || hasDelayed(g,t.to,t.name)) break;
      remove(g,t.card);p.judge.push(t.card);
      (p.flags.delayedAs??={})[t.card]=t.name;
      if(t.name==='乐不思蜀'||t.name==='兵粮寸断'){
        (p.flags.indulgenceBy??={})[t.card]=t.from;
        if(t.name==='乐不思蜀')countIndulgence(g,t.from,t.to,'placed');
        else countControl(g,t.from,t.to,'shortages');
      }
      emit(g,{type:'status',from:t.from,to:t.to,label:t.name+'置入判定区'});
      targetResult(g,t.playId,t.targetKey,'resolved','置入判定区');break;
    }
    case 'cardJizhi':
      ask(g,t.seat,'集智：是否摸一张牌？',[opt('invoke','发动集智',{k:'cardSkill',from:t.seat,name:'集智'},{k:'draw',seat:t.seat,n:1}),opt('pass','放弃发动')],{skill:'集智'});break;
    case 'cardSkill':emit(g,{type:'skill',from:t.from,to:t.to,label:t.name});break;
    case 'cardEquipment':emit(g,{type:'equip',from:t.from,to:t.to,label:t.name});break;
    case 'cardCounter': {
      if(g.turn.danlao?.[t.playId]?.includes(t.to)){targetResult(g,t.playId,t.targetKey,'prevented','啖酪');break;}
      if(resolveKingdomCounter(g,t))break;
      if(noResponse(g,t)){push(g,...t.yes);break;}
      if(!g.players[t.to]?.alive)break;
      const queue:number[]=t.queue.filter((i:number)=>g.players[i].alive);
      if(!queue.length) {
        endCounter(g,t.playId);
        if(t.negated) {
          log(g,t.name+'对'+g.players[t.to].name+'的效果被无懈可击抵消。');
          targetResult(g,t.playId,t.targetKey,'countered','被无懈可击');
        }
        push(g,...(t.negated?t.no:t.yes));break;
      }
      const seat=queue[0];
      push(g,{k:'response',seat,name:'无懈可击',playId:t.playId,targetKey:t.targetKey,fuqiSeats:t.fuqiSeats,
        prompt:'是否无懈'+(t.negated?'上一张无懈可击':t.name)+'？目标：'+g.players[t.to].name,
        success:[{...t,counterDepth:(t.counterDepth??0)+1,negated:!t.negated,queue:order(g,g.active)}],failure:[{...t,queue:queue.slice(1)}]});
      break;
    }
    case 'cardEffect': cardEffect(g,t);break;
    case 'cardSurrender': {
      const w=equipment(g,t.from,'武器');
      if(w!==undefined&&g.players[t.to].alive&&preventCartExit(g,w)){
        targetResult(g,t.playId,t.targetKey,'prevented','大攻车抵消移出，扣除一点耐久')
      }else if(w!==undefined && g.players[t.to].alive){
        remove(g,w);addToHand(g,t.to,w);log(g,g.players[t.from].name+' 交出了'+label(g,w)+'。');
        targetResult(g,t.playId,t.targetKey,'resolved','交出武器');
      }
      targetResult(g,t.playId,1,'skipped','未出杀');
      break;
    }
    case 'cardChooseFrom': chooseFrom(g,t);break;
    case 'cardExtract': extract(g,t);break;
    case 'cardHarvest': {
      const pool:number[]=[];
      for(let i=0;i<t.count;i++) {
        const id=takeTop(g);if(id===undefined)break;
        g.table.push(id);pool.push(id);
      }
      (g.turn.harvest??={})[t.card]=pool;
      (g.turn.harvestReveal??={})[t.card]=reveal(g,'show','五谷丰登',pool,{seat:t.from,note:'按行动顺序各取一张'});
      log(g,'五谷丰登展示 '+pool.map(id=>label(g,id)).join('、')+'。');break;
    }
    case 'cardHarvestPick': {
      const pool:number[]=g.turn.harvest[t.card], idx=pool.indexOf(t.id);
      if(idx>=0 && g.table.includes(t.id)) {
        pool.splice(idx,1);remove(g,t.id);addToHand(g,t.to,t.id);
        reveal(g,'pick','五谷丰登',[t.id],{group:g.turn.harvestReveal?.[t.card],seat:t.to,note:'收入手牌'});
        targetResult(g,t.playId,t.targetKey,'resolved','取得'+label(g,t.id));
        log(g,g.players[t.to].name+' 从五谷丰登获得'+label(g,t.id)+'。');
      }
      break;
    }
    case 'cardHarvestEnd': {
      const left=(g.turn.harvest[t.card] as number[]).filter(id=>g.table.includes(id));
      if(left.length)reveal(g,'discard','五谷丰登',left,{group:g.turn.harvestReveal?.[t.card],note:'无人领取，置入弃牌堆'});
      for(const id of left)discard(g,id);
      delete g.turn.harvestReveal?.[t.card];
      delete g.turn.harvest[t.card];break;
    }
    case 'delayed': {
      const {seat,card}=t,p=g.players[seat];
      if(!p.alive || !p.judge.includes(card))break;
      const name=p.flags.delayedAs?.[card]??g.cards[card].name;
      const placer=p.flags.indulgenceBy?.[card];
      delete p.flags.delayedAs?.[card];
      remove(g,card);g.table.push(card);g.lastCard=card;
      log(g,p.name+' 开始结算'+name+'。');
      reveal(g,'resolve',name,[card],{seat,note:'从判定区移至处理区'});
      const playId=openPlay(g,null,name,[seat]);
      push(g,counter(g,seat,name,[{k:'judge',seat,then:{k:'cardDelayedResult',seat,delayCard:card,name,placer,playId,targetKey:0}}],
        [{k:'cardDelayedCancel',seat,delayCard:card,name}],playId,0),{k:'useFinish',playId});
      break;
    }
    case 'cardDelayedCancel':
      if(t.name==='闪电') passLightning(g,t.seat,t.delayCard);
      else discard(g,t.delayCard);
      break;
    case 'cardDelayedResult': {
      const result={...g.cards[t.card],suit:effectiveSuit(g,t.seat,t.card),rank:t.judgeRank??g.cards[t.card].rank};
      if(t.name==='乐不思蜀') {
        if(result?.suit!=='红桃'){
          g.turn.skipPlay=true;g.turn.indulgenceSkip={seat:t.seat,from:t.placer};
          emit(g,{type:'status',to:t.seat,label:'跳过出牌阶段'});
          log(g,'乐不思蜀生效，本回合跳过出牌阶段。');
        }
        targetResult(g,t.playId,t.targetKey,'resolved',result?.suit==='红桃'?'判定红桃，正常出牌':'跳过出牌阶段');
        discard(g,t.delayCard);
      } else if(t.name==='兵粮寸断'){
        if(result.suit!=='梅花'){g.turn.skipDraw=true;g.turn.shortageSkip={seat:t.seat,from:t.placer};emit(g,{type:'status',to:t.seat,label:'跳过摸牌阶段'});}
        discard(g,t.delayCard);
      } else if(result?.suit==='黑桃' && result.rank>=2 && result.rank<=9) {
        push(g,{k:'damage',from:null,to:t.seat,n:3,name:'闪电',nature:'thunder',card:t.delayCard,playId:t.playId,targetKey:t.targetKey},{k:'finishCard',card:t.delayCard});
      } else {
        passLightning(g,t.seat,t.delayCard);
        targetResult(g,t.playId,t.targetKey,'resolved','闪电未命中');
      }
      break;
    }
    case 'duel': {
      if(t.startUse && t.playId===undefined) {
        const playId=openPlay(g,t.from,'决斗',[t.to]);announceCard(g,t.from,'决斗',[t.to]);
        revealUse(g,'use',t.from,'决斗',[],t.conversion??'离间');
        const before:Task[]=[],after:Task[]=[];
        for(const rule of frontier(g,'use'))rule.use?.(g,{from:t.from,name:'决斗',targets:[t.to],ids:[],playId,conversion:t.conversion},before,after)
        const duelTask={...t,playId,targetKey:0,startUse:false};
        push(g,...before,...mobileAssaultUse(g,t.from,'决斗',[t.to],playId),...ambushWindow(g,t.from,'决斗',[t.uncounterable===false?counter(g,t.to,'决斗',[duelTask],[],playId,0):duelTask],[],playId),...after,{k:'useFinish',playId});
        if(skill(g,t.from,'无谋'))push(g,{k:'godsRash',seat:t.from});
      } else duel(g,t);
      break;
    }
    case 'slash':
      if(g.players[t.to]?.alive){
        if(!t.fuhunSlash&&fanChoice(g,t))break;
        const title=t.nature==='fire'?'火杀':t.nature==='thunder'?'雷杀':'杀';
        const playId=openPlay(g,t.from,title,[t.to]);
        const shadow=shadowUse(g,t.from,'杀',[t.to],t.physicals??[]);
        for(const rule of frontier(g,'use'))rule.use?.(g,{from:t.from,name:'杀',targets:[t.to],ids:t.physicals??[],playId,nature:t.nature,conversion:t.conversion,ride:t.ride},shadow.before,shadow.after)
        lingrenWindow(g,t.from,'杀',[t.to],playId,shadow.before)
        shadow.before.push(...mobileAidCard(g,t.from,title,t.physicals??[]));
        shadow.before.push(...mobileAssaultUse(g,t.from,'杀',[t.to],playId));
        shadow.before.push(...longyinSteps(g,t.from,t.physicals??[],playId,!!t.countedSlash));
        const passion=(t.physicals?.length&&t.physicals.every((id:number)=>red(g,id,t.from)))?
          [t.from,t.to].filter(i=>skill(g,i,'激昂')).map(seat=>({k:'mountPassion',seat})):[];
        announceCard(g,t.from,title,[t.to]);push(g,...shadow.before,...passion,...ambushWindow(g,t.from,'杀',[{...t,k:'cardSlashGroup',...slashBonuses(g,t.from),targets:[t.to],playId}],[],playId),...shadow.after,{k:'useFinish',playId});
      }
      break;
    case 'cardSlashGroup':slashGroup(g,t);break;
    case 'cardPrepareStrikes':prepareStrikes(g,t);break;
    case 'cardPrepareOne': {
      const group=t.group,strike=t.strike,from=strike.from,to=strike.to;
      if(strike.ignoreArmor && equipment(g,to,'防具')!==undefined && ['青釭剑','七宝刀'].includes(weapon(g,from)))
        emit(g,{type:'equip',from,to,label:weapon(g,from)});
      push(g,{...group,ready:[...group.ready,strike]});
      if(weapon(g,from)==='雌雄双股剑' && g.players[from].gender!==g.players[to].gender)
        push(g,{k:'cardDoubleSword',from,to});
      break;
    }
    case 'cardFollowSlash': {
      if(!g.players[t.to].alive || !g.players[t.from].alive) break;
      if(t.borrowId!==undefined){
        targetResult(g,t.borrowId,0,'answered','使用杀');startTarget(g,t.borrowId,1);
      }
      if(t.via)emit(g,{type:'equip',from:t.from,to:t.to,label:t.via});
      const ids:number[]=t.paid??(t.responseCard!==undefined?[t.responseCard]:[]);
      if(g.active===t.from && g.phase==='出牌阶段')g.turn.usedSlashDuringPlay=true;
      const slash={k:'slash',from:t.from,to:t.to,name:'杀',conversion:t.conversion,card:ids[0],physicals:ids,black:t.responseBlack??false,nature:t.responseNature,soulBonus:t.soulBonus,fuhunSlash:t.fuhunSlash};
      if(t.halberd && t.responseSeat===t.from)push(g,{...slash,k:'cardFollowTargets',targets:[t.to]});
      else push(g,slash);
      break;
    }
    case 'cardFollowTargets': {
      const valid=order(g,g.active).filter(i=>!t.targets.includes(i)&&canSlash(g,t.from,i));
      const accept={...t,k:'cardFollowCommit'};
      if(t.targets.length===3||!valid.length)push(g,accept);
      else ask(g,t.from,'方天画戟：选择额外目标或确认',[
        ...seats(g,valid,to=>({...t,targets:[...t.targets,to]})),opt('confirm','确认目标',accept)]);
      break;
    }
    case 'cardFollowCommit': {
      if(t.targets.length>1&&t.halberd!==false)emit(g,{type:'equip',from:t.from,label:'方天画戟'});
      const title=t.nature==='fire'?'火杀':t.nature==='thunder'?'雷杀':'杀';
      const ordered=order(g,g.active).filter(i=>t.targets.includes(i)),playId=openPlay(g,t.from,title,ordered);
      const shadow=shadowUse(g,t.from,'杀',ordered,t.physicals??[]);
      for(const rule of frontier(g,'use'))rule.use?.(g,{from:t.from,name:'杀',targets:ordered,ids:t.physicals??[],playId,nature:t.nature,conversion:t.conversion},shadow.before,shadow.after)
      lingrenWindow(g,t.from,'杀',ordered,playId,shadow.before)
      shadow.before.push(...mobileAidCard(g,t.from,title,t.physicals??[]));
      shadow.before.push(...mobileAssaultUse(g,t.from,'杀',ordered,playId));
      shadow.before.push(...longyinSteps(g,t.from,t.physicals??[],playId,false));
      const passion=t.physicals?.length&&t.physicals.every((id:number)=>red(g,id,t.from))?
        [t.from,...ordered].filter(i=>skill(g,i,'激昂')).map(seat=>({k:'mountPassion',seat})):[];
      announceCard(g,t.from,title,ordered);push(g,...shadow.before,...passion,...ambushWindow(g,t.from,'杀',[{...t,k:'cardSlashGroup',playId,...slashBonuses(g,t.from)}],[],playId),...shadow.after,{k:'useFinish',playId});break;
    }
    case 'cardRedirect': {
      const valid=redirectTargets(g,t,t.cost);
      ask(g,t.to,'流离：选择新的目标',[...seats(g,valid,to=>({...t,k:'cardRedirectCommit',newTarget:to})),
        opt('pass','放弃流离',{...t,k:'cardSlashGroup',redirected:true})],{skill:'流离',selectedCards:[t.cost]});break;
    }
    case 'cardRedirectCommit':
      emit(g,{type:'skill',from:t.to,to:t.newTarget,label:'流离'});
      log(g,g.players[t.to].name+' 发动流离，将杀转向'+g.players[t.newTarget].name+'。');
      {
        const targets=t.targets.map((i:number)=>i===t.to?t.newTarget:i);
        redirectTarget(g,t.playId,t.to,t.newTarget);
        announceCard(g,t.from,'杀',targets);push(g,{...t,k:'cardSlashGroup',targets,redirected:true});
        discard(g,t.cost);
      }break;
    case 'cardDoubleSword':
      ask(g,t.from,'是否发动雌雄双股剑？',[opt('invoke','发动雌雄双股剑',{...t,k:'cardDoubleCost'}),opt('pass','放弃发动')]);break;
    case 'cardDoubleCost': {
      emit(g,{type:'equip',from:t.from,to:t.to,label:'雌雄双股剑'});
      const pick=opt('draw','令对方摸一张牌',{k:'draw',seat:t.from,n:1});
      const opts=g.players[t.to].hand.filter(id=>!jileiLocked(g,t.to,id)).map(id=>opt('discard:'+id,'弃置'+label(g,id),{k:'discard',card:id}));
      if(opts.length) ask(g,t.to,'雌雄双股剑：弃一张手牌或让对方摸牌',[...opts,pick]);
      else push(g,...pick.next);
      break;
    }
    case 'cardIronResult':
      push(g,{...t,k:'cardPrepareOne',strike:{...t.strike,unavoidable:!!g.cards[t.card]&&red(g,t.card,t.group?.from)}});break;
    case 'cardSlashDefend':slashDefend(g,t);break;
    case 'cardSlashHit':slashHit(g,t);break;
    case 'cardDodged':dodged(g,t);break;
    case 'cardAxe': {
      const ids:number[]=t.selected;
      if(ids.length===2) {
        emit(g,{type:'equip',from:t.from,to:t.to,label:'贯石斧'});
        push(g,{...t,k:'cardSlashHit'});
        for(const id of ids) discard(g,id);
      } else {
        const options=t.candidates.filter((id:number)=>!ids.includes(id)).map((id:number)=>opt('axe:'+id,label(g,id),{...t,selected:[...ids,id]}));
        ask(g,t.from,'贯石斧：选第'+(ids.length+1)+'张弃牌，令杀仍生效',[...options,opt('pass','放弃发动')]);
      }
      break;
    }
    default: return false;
  }
  return true;
}
