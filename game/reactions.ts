import { blockedResponse,frontier } from "./expansions/frontier"
import { armorCost } from './expansions/frontier/armor'
import {failOath,mou,oathDamage,oathHit,oathKill,oathUse,usableStars} from './expansions/mobile-oaths'
import {ambushWindow} from './expansions/mobile-ambush'
import {aocaiResponse,detachCurse} from './expansions/mobile-stratagems'
import {huanshi,jileiLocked,councilUse} from './expansions/mobile-council'
import {identityResponse} from './expansions/identity-mobile';
import {mobileAidCard} from './expansions/mobile-aid';
import {offerRenxin} from './expansions/mobile-provisions';
import {pairedSlash,hasJieFuhun} from './expansions/mobile-awakenings';
import {fame2015CourtOptions, fame2015Damage, rememberBasic} from './expansions/fame-2015-court';
import { assaultIgnoresArmor, isFameWarrior, wineForbidden } from './expansions/limit-fame-warriors';
import {stealAfterDamage,recoverEquipment} from './expansions/thunder-gods';
import {noResponse,thunderDamage} from './expansions/thunder';
import {addToHand, ask, discard, draw, emit, label, log, opt, order, nextSeat, push, random, red, remove, skill, takeTop } from './shared';
import { announceCard, canSlash, distance } from './cards';
import { effectiveSuit, skillSourceId } from './shared';
import {judgmentName,judgmentOutcome,reveal,revealUse} from './reveals';
import { armyDamage,dragonNature } from './expansions/shadow-gods';
import { survivesWounds, windDying, windPreDamage, windResponse, wounds } from './expansions/wind';
import {cardMeta} from './catalog';
import {spreadElement} from './military';
import {slashNature} from './military-deck';
import {breakthroughAfterDamage} from './expansions/mobile-breakthrough';
import {kingdomCounterOptions} from './kingdoms-cards';
import {competitionWinner,competitionBurial} from './competition';
import { hasPrinted, kingdomDyingSkills, scheduleKingdomSkill } from './kingdoms-generals';
import {forestSourceDamage} from './forest';
import {onGodDeath,divineWeather,divineBattleDamage} from './expansions/fire-forest-gods';
import { currentPlay, openPlay, recordResponse, targetResult } from './resolution';
import { kingdomJizhi } from './kingdoms-timing';
import type { Game, Option, Task } from './types';
import {shadowHurt,shadowUse} from './expansions/shadow';
import {mobileCardActivity} from './expansions/mobile-card-activity';
import {chongzhenSteps} from './expansions/mobile-support';
import {fuqiSeats} from './expansions/mobile-assault';
import {soulOptions} from './expansions/mountain-gods';
import {mountainInjured,mountainDeath} from './expansions/mountain';

function paidNext(tasks:Task[], ids:number[], black:boolean, seat:number):Task[]{
  return tasks.map(a=>({...a,paid:ids,responseCard:ids.length===1?ids[0]:undefined,responseBlack:black,responseSeat:seat}));
}

function answer(g:Game,t:Task){
  if((t.fuqiSeats??g.turn.fuqi?.[t.playId])?.includes(t.seat)){push(g,...t.failure);return;}
  if(noResponse(g,t)){push(g,...t.failure);return;}
  const seat:number=t.seat,p=g.players[seat],name:string=t.name;
  if(!p?.alive||(name==='杀'&&seat===g.active&&g.turn.tianyi==='lost'&&t.success.some((s:Task)=>s.k==='cardFollowSlash'))){push(g,...t.failure);return;}
  if(name==='杀'&&(seat===g.active&&g.turn.mobileUseNoSlash||p.flags.mobileGrain?.length&&skill(g,seat,'屯储'))&&(t.useSlashTo!==undefined||t.success.some((s:Task)=>s.k==='cardFollowSlash'))){push(g,...t.failure);return;}
  const build=()=>responseOptions(g,t);
  const options=build();
  options.push(...kingdomRevealOptions(g,seat,options,build));
  // These self-rescues replace the normal 桃 payment and thus its continuation.
  // If recovery is denied, check the original dying window again after the skill
  // has finished. This retains its pending savers and once-only triggers.
  if(t.dyingSeat===seat&&g.turn.farDenyHeal?.includes(seat)){
    const dying=t.success?.find((task:Task)=>task.k==='dying')
    if(dying)for(const choice of options)if(choice.next.some(step=>step.k==='militaryNirvana'||step.k==='northRebirth'))
      choice.next.push(dying)
  }
  if(!options.length){push(g,...t.failure);return;}
  options.push(opt('pass','放弃响应',...t.failure));
  ask(g,seat,t.prompt??('请打出'+name),options,t.assist?{skill:t.assist}:undefined);
  if(name==='无懈可击'||name==='桃')g.decision!.privateResponse=true;
  if(g.turn.eastKuangcai!=null&&g.active===seat)g.decision!.timedResponse=true;
}
function responseOptions(g:Game,t:Task):Option[]{
  const seat:number=t.seat,p=g.players[seat],name:string=t.name;
  const handLocked=g.turn.xiongluanTo===seat||g.turn.btOath?.[seat]!==undefined;
  const options:Option[]=handLocked?[]:windResponse(g,t);
  if(g.edition==='mobile'&&g.mode!=='kingdoms')aocaiResponse(g,t,options)
  options.push(...identityResponse(g,t));
  if(g.mode!=='kingdoms')options.push(...fame2015CourtOptions(g,seat,t));
  if(name==='闪'&&!t.fameShifeiTried&&g.players[g.active]?.alive&&skill(g,seat,'饰非'))
    options.push(opt('skill:饰非','饰非 · 令行动者摸一张，再检查手牌数',{k:'fameShifei',seat,req:t}));
  options.push(...soulOptions(g,seat,{...t,handLocked}));
  const stars=usableStars(g,seat)
  for(const id of [...p.hand,...p.equip,...stars]){
    const c=g.cards[id],hand=p.hand.includes(id)||stars.includes(id);
    if(hand && (handLocked||jileiLocked(g,seat,id)))continue;
    if(hand && name==='无懈可击' && c.name==='无懈可击·国'){
      options.push(...kingdomCounterOptions(g,t,id));
      continue;
    }
    const wushen=hand&&skill(g,seat,'武神')&&effectiveSuit(g,seat,id)==='红桃';
    const dragon=hand&&dragonNature(g,seat,[id]);
    const shizhi=hand&&c.name==='闪'&&p.hp===1&&skill(g,seat,'矢志');
    const native=hand&&!wushen&&!dragon&&!shizhi&&(c.name===name||name==='杀'&&!!slashNature(c.name));
    const wineSelf=hand&&!wushen&&!dragon&&name==='桃'&&t.dyingSeat===seat&&c.name==='酒'&&!skill(g,seat,'禁酒')&&!wineForbidden(g,seat);
    if(wineSelf)options.push(opt('card:'+id,label(g,id)+' · 自救',{k:'payResponse',req:{...t,name:'酒'},ids:[id]}));
    let converted='';
    if(name==='杀'){
      if(hand&&c.name==='酒'&&skill(g,seat,'禁酒'))converted='禁酒';
      if(wushen)converted='武神';
      if(dragon)converted='龙怒';
      if(skill(g,seat,'武圣')&&(!p.kingdom||g.edition==='mobile'||hand)&&red(g,id))converted='武圣';
      if(skill(g,seat,'龙胆')&&hand&&c.name==='闪')converted='龙胆';
      if(shizhi)converted='矢志';
    }else if(name==='闪'){
      if(skill(g,seat,'龙胆')&&hand&&(c.name==='杀'||slashNature(c.name)))converted='龙胆';
      if(skill(g,seat,'倾国')&&hand&&!red(g,id))converted='倾国';
    }else if(name==='无懈可击'&&(hand||p.hero==='界卧龙诸葛亮')&&skill(g,seat,'看破')&&!mou(g,seat,'看破')&&!red(g,id))converted='看破';
    else if(name==='桃'&&skill(g,seat,'急救')&&g.active!==seat&&red(g,id))converted='急救';
    if(name==='桃'&&hand&&t.dyingSeat===seat&&!wineForbidden(g,seat)&&skill(g,seat,'酒池')&&c.suit==='黑桃')
      options.push(opt('jiuchi:'+id,'酒池 · '+label(g,id)+' 作酒自救',{k:'payResponse',req:{...t,name:'酒'},ids:[id],skill:'酒池'}));
    if(t.useSlashTo!==undefined&&!canSlash(g,seat,t.useSlashTo,[id],!!t.ignoreSlashDistance))continue;
    if(native||converted)options.push(opt((wineSelf?'jijiu:':'card:')+id,(native?'':converted+' · ')+label(g,id),{k:'payResponse',req:t,ids:[id],skill:native?'':converted}));
  }
  const unlocked=!handLocked&&name==='杀'&&p.hand.length>=2&&(hasJieFuhun(g,seat)||p.equip.some(id=>g.cards[id].name==='丈八蛇矛'))?pairedSlash(g,seat).length:0
  if(!handLocked&&name==='杀'&&unlocked>=2&&hasJieFuhun(g,seat)&&(t.useSlashTo===undefined||canSlash(g,seat,t.useSlashTo,[],!!t.ignoreSlashDistance)))
    options.push(opt('fuhun','父魂 · 两张手牌当普通杀',{k:'mobileFuhun',seat,req:t}));
  if(!handLocked&&name==='杀'&&unlocked>=2&&p.equip.some(id=>g.cards[id].name==='丈八蛇矛'))
    options.push(opt('spear','丈八蛇矛 · 两张手牌当杀',{k:'spearPayment',req:t,ids:[]}));
  if(name==='闪'&&!g.turn.noArmor?.includes(seat)&&!t.ignoreArmor&&!t.triedArmor){
    const armor=p.equip.find(id=>['八卦阵','先天八卦阵'].includes(g.cards[id].name))
    if(armor!=null){
      const judgeName=g.cards[armor].name
      options.push(opt('armor',judgeName+' · 判定',{k:'skillEvent',seat,name:judgeName},{k:'judge',seat,then:{k:'armorResult',req:t,judgeName}}))
    }
  }
  if(name==='闪'&&!g.turn.noArmor?.includes(seat)&&!t.ignoreArmor&&!t.triedArmor&&skill(g,seat,'八阵')&&!p.equip.some(id=>cardMeta[g.cards[id].name].type==='防具'))
    options.push(opt('skill:八阵','八阵 · 以八卦阵判定',{k:'skillEvent',seat,name:'八阵'},{k:'judge',seat,then:{k:'armorResult',req:t,judgeName:'八阵'}}));
  if(name==='桃'&&t.dyingSeat===seat&&skill(g,seat,'涅槃')&&!p.flags.nirvanaUsed)
    options.push(opt('skill:涅槃','涅槃 · 复原、摸三张并回复至三点体力',{k:'militaryNirvana',seat}));
  const lordSkill=name==='杀'?'激将':name==='闪'?'护驾':'';
  if(lordSkill&&!t.noLord&&!t.triedLord&&skill(g,seat,lordSkill)){
    const allies=order(g,g.active).filter(i=>i!==seat&&g.players[i].faction===(name==='杀'?'蜀':'魏'));
    if(allies.length)options.push(opt('lord',lordSkill+' · 请同势力响应',{k:'skillEvent',seat,name:lordSkill},
      {k:'lordAssist',seat,name,allies,success:t.success,failure:[{...t,triedLord:true}],playId:t.playId,targetKey:t.targetKey}));
  }
  for(const rule of frontier(g,'response'))rule.response?.(g,{...t,handLocked},options)
  // Check after all conversions, including later modules. Recheck at payment
  // because some multi-step responders choose the physical cards afterwards.
  return options.filter(o=>!o.next.some(next=>next.k==='payResponse'&&blockedResponse(g,seat,next.req?.name??name,next.ids??[])));
}

function canUseKingdomAfterSkill(g:Game,t:Task,name:string){
  const source=t.from==null?undefined:g.players[t.from];
  if(name==='奸雄')return (t.physicals?.length?t.physicals:[t.card]).some((id:number)=>g.table.includes(id));
  if(name==='反馈')return !!source?.alive&&!!(source.equip.length||source.hand.length);
  return name!=='刚烈'||!!source?.alive;
}

function afterDamage(g:Game,t:Task){
  const to:number=t.to,from:number|null=t.from,p=g.players[to];
  if(!p.alive)return;
  if(!t.afterSkill){mountainInjured(g,t);shadowHurt(g,t);}
  if(p.kingdom&&!t.afterSkill){
    const eligible=['奸雄','反馈','刚烈','节命','放逐','遗计'].filter(name=>(skill(g,to,name)||hiddenKingdomSlot(g,to,name))&&canUseKingdomAfterSkill(g,t,name))
    if(eligible.length>1){
      const options=eligible.map(name=>{
        const hidden=hiddenKingdomSlot(g,to,name)
        const tasks=eligible.filter(other=>other!==name).map(afterSkill=>({...t,k:'kgAfterSkill',afterSkill}))
        return opt(hidden??'skill:'+name,'先结算'+name,{...t,k:'kgAfterSkill',afterSkill:name},...tasks)
      })
      ask(g,to,'受到伤害后 · 选择先结算的技能',[...options,opt('pass','本次均不发动')])
      if(eligible.some(name=>hiddenKingdomSlot(g,to,name)))g.decision!.privateToActor=true
    }else if(eligible.length)push(g,{...t,k:'kgAfterSkill',afterSkill:eligible[0]})
    return;
  }
  const handles=(name:string)=>(skill(g,to,name)||t.afterSkill===name&&!!hiddenKingdomSlot(g,to,name))&&(!t.afterSkill||t.afterSkill===name);
  if(!p.kingdom&&breakthroughAfterDamage(g,t))return;
  const attacker=from==null?undefined:g.players[from];
  const cards:number[]=(t.physicals?.length?t.physicals:t.card==null?[]:[t.card]).filter((id:number)=>g.table.includes(id));
  if(handles('奸雄')&&cards.length){
    ask(g,to,'是否以奸雄获得伤害牌？',[opt('invoke','奸雄 · 获得'+cards.map(id=>label(g,id)).join('、'),{k:'skillEvent',seat:to,name:'奸雄'},{k:'moveHand',to,cards}),opt('pass','放弃发动')],{skill:'奸雄',revealed:cards});
  }else if(handles('反馈')&&attacker?.alive&&(attacker.hand.length||attacker.equip.length)){
    const announcement={k:'skillEvent',seat:to,to:from,name:'反馈'};
    const options=attacker.equip.map(id=>opt('equip:'+id,'反馈 · '+label(g,id),announcement,{k:'moveHand',to,card:id}));
    if(attacker.hand.length)options.unshift(opt('hand','反馈 · 随机手牌',announcement,{k:'feedback',to,from}));
    ask(g,to,'反馈 · 选择伤害来源的一张牌',[...options,opt('pass','放弃发动')],{skill:'反馈'});
  }else if(handles('刚烈')&&attacker?.alive){
    ask(g,to,'是否发动刚烈？',[opt('invoke','刚烈 · 判定',{k:'skillEvent',seat:to,to:from,name:'刚烈'},{k:'judge',seat:to,then:{k:'ganglie',to,from}}),opt('pass','放弃发动')],{skill:'刚烈'});
  }else if(handles('节命')){
    push(g,...Array.from({length:t.n},()=>({k:'fireJieming',seat:to})));
  }else if(handles('放逐')){
    push(g,{k:'forestExile',seat:to});
  }else if(handles('归心')){
    push(g,...Array.from({length:t.n},()=>({k:'godsReturn',seat:to})));
  }else if(handles('遗计')){
    push(g,...Array.from({length:t.n},()=>({k:'yiji',seat:to})));
  }
  if(t.afterSkill)bindKingdomDeclaration(g,to,t.afterSkill)
}

import { bindKingdomDeclaration, kingdomBurial, kingdomWinner, kingdomRevealOptions, showKingdom, hiddenKingdomSlot } from './kingdoms';
// Detached reserves are not hand/equipment cards and cannot pass to 行殇.
// Clear ownership before notifying discard observers, which can move them again.
function releaseReserves(g:Game,seat:number,zones:string[]){
  const flags=g.players[seat].flags
  for(const key of zones){
    const cards:number[]|undefined=flags[key]
    if(!cards)continue
    delete flags[key]
    for(const id of cards)discard(g,id,'move')
  }
}
function terminalBurial(g:Game,seat:number){
  // A decisive death skips the normal forestBurial queue and its expansion hooks.
  const p=g.players[seat],f=p.flags
  releaseReserves(g,seat,['btReserve','btHidden','mobilePower','mobileScepter','mobileArmy',
    'mobileBrews','mobileGrain','mobileFeng','mobileKuangbi','mobileBooks'])
  delete f.kuangbiSources
  const cards=[f.zhoufu?.card,f.mobileBrush?.card,...Object.values(f.shefu??{}) as number[]]
  delete f.zhoufu
  delete f.mobileBrush
  delete f.shefu
  for(const id of cards)if(id!=null)discard(g,id,'move')
  for(const id of [...p.hand,...p.equip,...p.judge])discard(g,id)
}
/** 武魂 can kill the lord, or exhaust the draw pile during judgment, before the
 * original death reaches forestBurial. Do not resolve rewards or restart prompts. */
export function finishPendingBurials(g:Game){
  const pending=new Set<number>()
  for(const task of g.stack)if(task.k==='forestBurial'&&!g.players[task.to].alive)pending.add(task.to)
  for(const seat of [...pending].reverse())terminalBurial(g,seat)
}
function checkDeath(g:Game,t:Task){
  const p=g.players[t.to];
  if(!p.alive||p.hp>0&&!t.direct)return;
  const nightmare=skill(g,t.to,'武魂');
  if(t.from!=null&&t.from!==t.to&&skill(g,t.from,'连破'))g.turn.consecutive=[...new Set([...(g.turn.consecutive??[]),t.from])];
  if(t.reviewGift!==undefined)push(g,{k:'shadowReward',seat:t.reviewGift});
  if(p.kingdom)showKingdom(g,t.to,['head','deputy'],true);
  const deathOrder=p.kingdom?order(g,g.active):[];
  const sever=p.kingdom&&t.from!=null&&skill(g,t.to,'断肠');
  mountainDeath(g,t.to,t.from);
  // The legacy deck order is part of saved decisions. Keep its original timing.
  const legacy=g.poolRevision!==2
  const mountainCards=[...p.flags.fields??[],...(p.flags.ren==null?[]:[p.flags.ren])]
  if(legacy)for(const id of mountainCards)discard(g,id)
  if (p.hero==='陆绩') for (const player of g.players) delete player.flags.oranges;
  for(const rule of frontier(g,'death'))rule.death?.(g,t.to,t.from??null)
  if(legacy)for(const rule of frontier(g,'afterDeath'))rule.afterDeath?.(g,t.to)
  p.alive=false;
  delete p.flags.mobileJuejingDying;
  // Clearing a pile can immediately activate 清俭 and other discard observers.
  // The fallen hero must be excluded, while all living observers still run.
  if(!legacy){
    for(const id of mountainCards)discard(g,id,'move')
    for(const rule of frontier(g,'afterDeath'))rule.afterDeath?.(g,t.to)
    releaseReserves(g,t.to,['rong','kong','kgLuoshenReserve'])
  }
  onGodDeath(g,t.to);
  for(const id of [...wounds(g,t.to)])discard(g,id);
  if(t.from!=null&&t.from!==t.to)oathKill(g,t.from)
  emit(g,{type:'death',from:t.from??undefined,to:t.to,label:'阵亡'});
  log(g,p.name+'（'+p.hero+'）阵亡，身份为'+p.role+'。');
  const survivors=g.players.filter(s=>s.alive);
  if(g.competition)competitionWinner(g,t.to);
  else if(g.mode==='kingdoms')kingdomWinner(g);
  else if(p.role==='主公'){
    g.winner=survivors.length===1&&survivors[0].role==='内奸'?'内奸':'反贼';
  }else if(!survivors.some(s=>s.role==='反贼'||s.role==='内奸')){
    g.winner='主公与忠臣';
  }
  if(g.winner){
    if(legacy)for(const id of [...p.hand,...p.equip,...p.judge])discard(g,id)
    else terminalBurial(g,t.to)
    log(g,g.winner+' 获胜。');return
  }
  push(g,{...t,k:'forestBurial'});
  if(p.kingdom){
    for(const i of deathOrder.reverse()){
      if(i===t.to){if(sever)push(g,{k:'kgSever',seat:i,to:t.from});continue;}
      if(p.hand.length+p.equip.length)scheduleKingdomSkill(g,i,'行殇',{to:t.to});
      kingdomDyingSkills(g,t.to,t.from,true,i);
    }
    return;
  }
  const heir=order(g,g.active).find(i=>skill(g,i,'行殇'));
  if(heir!==undefined)push(g,{k:'forestInheritance',seat:heir,to:t.to});
  if(nightmare)push(g,{k:'windNightmare',seat:t.to});
}
function bury(g:Game,t:Task){
  const p=g.players[t.to];
  for(const id of [...p.hand,...p.equip,...p.judge])discard(g,id);
  if(g.competition){competitionBurial(g,t.to,t.from);return;}
  const killer=t.from==null?undefined:g.players[t.from];
  if(!killer?.alive)return;
  if(g.mode==='kingdoms'){kingdomBurial(g,t.to,t.from);return;}
  if(p.role==='反贼'){log(g,killer.name+' 击杀反贼，摸三张牌。');draw(g,t.from,3);}
  if(p.role==='忠臣'&&killer.role==='主公'){
    log(g,'主公击杀忠臣，弃置所有手牌和装备。');
    for(const id of [...killer.hand,...killer.equip])discard(g,id);
  }
}

export function handleReaction(g:Game,t:Task):boolean{
  const seat:number=t.seat;
  switch(t.k){
    case 'forestBurial':bury(g,t);break;
    case 'forestDeath':checkDeath(g,t);break;
    case 'forestSourceDamage':
      forestSourceDamage(g,t);
      if(t.from!=null && t.name==='杀' && !t.chain && !t.transferred && g.players[t.to].alive){
        if(g.players[t.from].equip.some(id=>g.cards[id].name==='三尖两刃刀'))push(g,{k:'kingdomTrident',from:t.from,to:t.to});
        if(g.players[t.to].equip.length||g.mode==='kingdoms'&&g.edition==='mobile'&&g.players[t.to].hand.length)
          scheduleKingdomSkill(g,t.from,'狂斧',{to:t.to});
      }
      break;
    case 'response':answer(g,t);break;
    case 'spearPayment':{
      const req:Task=t.req, ids:number[]=t.ids;
      if(ids.length===2){push(g,{k:'payResponse',req,ids,skill:'丈八蛇矛'});break;}
      ask(g,req.seat,'丈八蛇矛 · 选择第 '+(ids.length+1)+' 张手牌',[
        ...pairedSlash(g,req.seat,ids[0]).map(id=>opt('card:'+id,label(g,id),{...t,ids:[...ids,id]})),
        opt('cancel','返回',req)]);break;
    }
    case 'payResponse':{
      const req:Task=t.req,ids:number[]=t.ids,p=g.players[req.seat];
      if(blockedResponse(g,req.seat,req.name,ids)){push(g,req);break}
      if(t.skill)emit(g,{type:'skill',from:req.seat,label:t.skill});
      const success:Task[]=req.success;
      if(g.edition==='mobile'&&g.mode!=='kingdoms'&&req.name==='无懈可击'){
        const blocked=fuqiSeats(g,req.seat)
        for(const task of success)if(task.k==='cardCounter')task.fuqiSeats=blocked
        if(blocked.length)emit(g,{type:'skill',from:req.seat,label:'伏骑',targets:blocked})
      }
      if(g.mode!=='kingdoms'&&!req.assist&&!req.respondOnly&&
        (req.name!=='杀'||success.some(step=>step.k==='cardFollowSlash'||step.k==='lordSlash')))
        rememberBasic(g,req.seat,req.name);
      const rescue=req.name==='桃'||req.name==='酒'?success.find(step=>step.k==='heal'):undefined;
      let rescueId:number|undefined;
      if(rescue) {
        rescueId=openPlay(g,req.seat,req.name,[rescue.to]);
        announceCard(g,req.seat,req.name,[rescue.to]);
      }else if(!success.some(step=>step.k==='cardFollowSlash'||step.k==='lordSlash')&&!recordResponse(g,req,req.seat)){
        emit(g,{type:'card',from:req.seat,to:req.from??undefined,label:req.name});
      }
      const black=ids.length>0&&ids.every(id=>!red(g,id));
      if(req.name==='杀'&&req.seat===g.active&&g.phase==='出牌阶段')g.turn.usedSlashDuringPlay=true;
      const halberd=req.useSlashTo!==undefined&&ids.length===1&&(t.bluffHalberd||p.hand.length===1&&p.hand[0]===ids[0])
        &&p.equip.some(id=>g.cards[id].name==='方天画戟');
      const nativeNature=!t.skill&&!t.alreadyRevealed&&ids.length===1?slashNature(g.cards[ids[0]].name):undefined;
      const responseNature=t.asNormal?undefined:t.bluffDeclaration ? slashNature(t.bluffDeclaration)
        : t.soulNature??(req.name==='杀'?dragonNature(g,req.seat,ids)??nativeNature:undefined);
      const follow:Task[]=paidNext(req.success,ids,black,req.seat).map(task=>({...task,halberd,responseNature,
        ...(task.k==='cardFollowSlash'&&t.skill?{conversion:t.skill}:{}),
        ...(task.k==='cardFollowSlash'&&!req.assist&&t.skill==='父魂'?{fuhunSlash:true}:{}),
        ...(task.k==='cardFollowSlash'&&!req.assist&&t.soulBonus?{soulBonus:t.soulBonus}:{})}));
      if(rescueId!==undefined){
        const i=follow.findIndex(step=>step.k==='heal');
        follow[i]={...follow[i],n:(follow[i].n??1)+(t.soulBonus??0),playId:rescueId,targetKey:0};
        follow.splice(i+1,0,{k:'useFinish',playId:rescueId});
      }
      const used=(rescue||req.name==='闪'||req.name==='无懈可击')&&!req.assist;
      if(used&&!req.respondOnly)oathUse(g,req.seat,rescueId)
      const followUse=!req.assist && success.some(step=>step.k==='cardFollowSlash'||step.k==='lordSlash');
      const shadow=used?shadowUse(g,req.seat,req.name,rescue?[rescue.to]:[],ids,req.respondOnly):
        {before:followUse?[]:mobileCardActivity(g,req.seat,ids,true),after:[]};
      if(!followUse)for(const rule of frontier(g,'use'))rule.use?.(g,{
        from:req.seat,name:req.name,ids,targets:rescue?[rescue.to]:[],playId:rescueId,
        respondTo:req.from??g.resolutionStack?.at(-1)?.source,respondPlayId:req.playId??g.resolutionStack?.at(-1)?.id,
        nature:responseNature,conversion:t.skill,response:true,respondOnly:!used||!!req.respondOnly,
      },shadow.before,shadow.after)
      const enhancedSoul=t.soulDiscard&&!req.assist&&!req.respondOnly?[{k:'mountSoulDiscard',seat:req.seat}]:[];
      const face=req.name==='杀'&&responseNature?(responseNature==='fire'?'火杀':'雷杀'):req.name;
      if(!used&&!followUse)councilUse(g,req.seat,req.name,ids,false,shadow.before)
      shadow.before.push(...mobileAidCard(g,req.seat,face,ids,!!(followUse||used&&!req.respondOnly)));
      if(t.skill==='龙胆'){
        const opponent=req.useSlashTo??success.find(step=>step.k==='cardFollowSlash')?.to??req.from;
        if(opponent!=null)shadow.before.push(...chongzhenSteps(g,req.seat,[opponent]));
      }
      const fallthrough=rescueId!=null?[{k:'useFinish',playId:rescueId},...req.failure]:req.failure
      const resolved=used&&!req.respondOnly?ambushWindow(g,req.seat,req.name,follow,fallthrough,rescueId):follow
      push(g,...shadow.before,...enhancedSoul,...resolved,...ids.map(card=>({k:'finishCard',card})),...shadow.after,{k:'shadowFinishResponse',seat:req.seat,name:req.name,ids},
        ...((followUse||used&&!req.respondOnly)&&g.active===req.seat&&skill(g,req.seat,'应援')?[{k:'mobileYingyuan',seat:req.seat,name:req.name,ids}]:[]));
      if(req.name==='无懈可击'&&skill(g,req.seat,'无谋'))push(g,{k:'godsRash',seat:req.seat});
      if(req.name==='闪'&&skill(g,req.seat,'雷击'))push(g,{k:'windLightning',seat:req.seat});
      if(req.name==='无懈可击'&&(!p.kingdom&&!(g.mode==='team3v3'&&p.heroId==='mobile:kingdoms:7')||kingdomJizhi(g,t))&&skill(g,req.seat,'集智'))
        ask(g,req.seat,'是否发动集智摸一张牌？',[opt('invoke','发动集智',{k:'skillEvent',seat:req.seat,name:'集智'},{k:'draw',seat:req.seat,n:1}),opt('pass','放弃发动')],{skill:'集智'});
      for(const id of ids)if(remove(g,id)!==false)g.table.push(id)
      if(!t.alreadyRevealed)revealUse(g,'respond',req.seat,req.name,ids,t.skill,responseNature);
      g.lastCard=ids[0]??null;
      log(g,p.name+' 打出'+req.name+'（'+ids.map(id=>label(g,id)).join('、')+'）。');break;
    }
    case 'armorResult':
      if(t.judgeName==='先天八卦阵'?effectiveSuit(g,t.req.seat,t.card)!=='黑桃':red(g,t.card,t.req.seat)){
        if(g.mode!=='kingdoms'&&!t.req.assist&&!t.req.respondOnly)rememberBasic(g,t.req.seat,'闪');
        if(!recordResponse(g,t.req,t.req.seat))emit(g,{type:'card',from:t.req.seat,to:t.req.from,label:'闪'});
        log(g,g.players[t.req.seat].name+' 的八卦阵判定成功，视为打出闪。');
        push(g,...paidNext(t.req.success,[],false,t.req.seat));
        push(g,...mobileCardActivity(g,t.req.seat,[],!!t.req.assist||!!t.req.respondOnly));
        mobileAidCard(g,t.req.seat,'闪',[]);
        if(skill(g,t.req.seat,'雷击'))push(g,{k:'windLightning',seat:t.req.seat});
      }else push(g,{...t.req,triedArmor:true});break;
    case 'lordAssist':{
      const allies:number[]=t.allies;
      if(!allies.length){push(g,...t.failure);break;}
      push(g,{k:'response',name:t.name,seat:allies[0],noLord:true,assist:t.name==='杀'?'激将':'护驾',playId:t.playId,targetKey:t.targetKey,
        prompt:'是否为 '+g.players[t.seat].name+' 的'+(t.name==='杀'?'激将':'护驾')+'打出'+t.name+'？',
        success:t.success,failure:[{...t,allies:allies.slice(1)}]});break;
    }
    case 'judge':{
      const curse=detachCurse(g,seat)
      const id=curse??takeTop(g);
      if(id===undefined){g.winner='和局';log(g,'无牌可供判定，本局和局。');break;}
      g.table.push(id);log(g,g.players[seat].name+' 的判定牌为 '+label(g,id)+'。');
      const group=reveal(g,'judge',judgmentName(t.then),[id],{seat,note:curse==null?'翻开牌堆顶的判定牌':'使用咒缚的牌判定'});
      push(g,{k:'rejudge',seat,card:id,then:t.then,group,judges:order(g,g.active).filter(i=>skill(g,i,'缓释',true)||skill(g,i,'鬼才')||skill(g,i,'鬼道')||hiddenKingdomSlot(g,i,'鬼才')||hiddenKingdomSlot(g,i,'鬼道'))});break;
    }
    case 'rejudge':{
      const judges:number[]=t.judges;
      if(!judges.length){push(g,{k:'judged',seat,card:t.card,then:t.then,group:t.group});break;}
      const j=judges[0],next={...t,judges:judges.slice(1)};
      if(skill(g,j,'缓释')){huanshi(g,j,t,next);break}
      const hidden=hiddenKingdomSlot(g,j,'鬼才')??hiddenKingdomSlot(g,j,'鬼道')
      const reveal=hidden?[{k:'kgShow',seat:j,slots:[hidden]}]:[]
      if(skill(g,j,'鬼道')||hiddenKingdomSlot(g,j,'鬼道')){
        const cards=[...g.players[j].hand,...g.players[j].equip].filter(id=>['黑桃','梅花'].includes(effectiveSuit(g,j,id))&&!jileiLocked(g,j,id));
        if(!cards.length){push(g,next);break;}
        ask(g,j,'鬼道 · 是否以黑色牌替换 '+label(g,t.card)+'？',[opt('pass','保留判定牌',next),...cards.map(id=>opt('card:'+id,label(g,id),
          ...reveal,{k:'windReplaceJudge',seat:j,card:id,prev:t.card,next:{...next,card:id}}))],{skill:'鬼道',revealed:[t.card]});if(hidden)g.decision!.privateToActor=true;break;
      }
      const actor=g.players[j],pair=actor.kingdom
      const equipment=pair?.edition==='mobile'&&(hidden?pair[hidden]==='界司马懿':
        pair.head==='界司马懿'&&pair.headShown||pair.deputy==='界司马懿'&&pair.deputyShown)
      const guicai=[...actor.hand,...(equipment?actor.equip:[])].filter(id=>!jileiLocked(g,j,id))
      if(!guicai.length){push(g,next);break;}
      ask(g,j,'鬼才 · 是否替换 '+label(g,t.card)+'？',[
        opt('pass','保留判定牌',next),
        ...guicai.map(id=>opt('card:'+id,(hidden?'明置鬼才 · ':'改判 · ')+label(g,id),...reveal,{k:'replaceJudge',seat:j,card:id,prev:t.card,next:{...next,card:id}}))],{skill:'鬼才',revealed:[t.card]});if(hidden)g.decision!.privateToActor=true;break;
    }
    case 'windReplaceJudge':case 'replaceJudge': {
      const wind=t.k==='windReplaceJudge'
      const owner=g.players[seat]
      // Recheck the physical source, including old saved choices and the one
      // variant of 缓释 that may take the top card. Do not consume the old
      // judgment or expose a replacement until the transfer succeeds.
      const supplied=owner.hand.includes(t.card)||owner.equip.includes(t.card)||t.huanshi&&g.pile.at(-1)===t.card
      if(!supplied||jileiLocked(g,seat,t.card)||wind&&!['黑桃','梅花'].includes(effectiveSuit(g,seat,t.card))||remove(g,t.card)===false){
        push(g,{...t.next,card:t.prev});break
      }
      const name=wind?'鬼道':t.huanshi?'缓释':'鬼才'
      reveal(g,'replace',judgmentName(t.next.then),[t.prev,t.card],{seat:t.next.seat,group:t.next.group,captions:['原判定','新判定'],note:g.players[seat].name+' 发动'+name});
      emit(g,{type:'skill',from:seat,to:t.next.seat,label:name});
      push(g,t.next);g.table.push(t.card)
      if(wind){remove(g,t.prev);addToHand(g,seat,t.prev)}
      else discard(g,t.prev)
      if(t.huanshi&&g.active!==seat&&red(g,t.card,seat)&&skill(g,seat,'明哲'))push(g,{k:'mobileMingzhe',seat})
      log(g,g.players[seat].name+' 发动'+name+(wind?'，取得原判定牌':'')+'，改判为 '+label(g,t.card)+'。');break;
    }
    case 'judgeSuitEnd':
      if(g.turn.judgeAs)delete g.turn.judgeAs[t.card]
      break
    case 'judged':
      if(t.judgeSuit)(g.turn.judgeAs??={})[t.card]=t.judgeSuit
      reveal(g,'result',judgmentName(t.then),[t.card],{seat,group:t.group,note:judgmentOutcome(g,seat,t.card,t.then,t.judgeRank)});
      if(!t.judgeSuit&&effectiveSuit(g,seat,t.card)!==g.cards[t.card].suit){emit(g,{type:'skill',from:seat,label:'红颜'});log(g,'红颜：此次判定视为红桃。');}
      emit(g,{type:'judge',to:seat,label:label(g,t.card)});
      push(g,{...t.then,card:t.card,...(t.judgeRank?{judgeRank:t.judgeRank}:{})},...(t.judgeSuit?[{k:'judgeSuitEnd',card:t.card}]:[]),{k:'finishCard',card:t.card});
      if(g.players[seat].faction==='魏'&&!red(g,t.card,seat)){
        const lord=order(g,nextSeat(g,seat)).find(i=>i!==seat&&skill(g,i,'颂威'));
        if(lord!==undefined)push(g,{k:'forestPraise',seat,to:lord});
      }
      if(skill(g,seat,'天妒'))ask(g,seat,'是否以天妒获得 '+label(g,t.card)+'？',[
        opt('invoke','获得判定牌',{k:'skillEvent',seat,name:'天妒'},{k:'moveHand',to:seat,card:t.card}),opt('pass','放弃发动')],{skill:'天妒',revealed:[t.card]});break;
    case 'damage': case 'loseHp': case 'frontierHit':{
      const p=g.players[t.to];
      if(!p.alive)break;
      const damage=t.k!=='loseHp';
      const from=t.from!=null&&g.players[t.from]?.alive?t.from:null;
      let n:number=t.n;
      if(t.k!=='frontierHit'){
        if(damage&&p.flags.oranges>0&&g.players.some((_,i)=>skill(g,i,'怀橘'))){p.flags.oranges--;emit(g,{type:'status',to:t.to,label:'怀橘防止伤害'});targetResult(g,t.playId,t.targetKey,'prevented','移除橘，防止伤害');break;}
        if(damage&&g.edition==='mobile'&&oathDamage(g,t))break
        const luoyi=damage&&!t.chain&&from===g.active&&g.turn.luoyi&&['杀','决斗'].includes(t.name)&&
          ((g.mode!=='kingdoms'&&!(g.mode==='team3v3'&&g.players[from].heroId==='mobile:kingdoms:19'))||g.edition!=='mobile'||!t.transferred&&(t.playId==null||currentPlay(g,t.playId)?.source===from));
        const base=t.windAmount??(Number(t.n??1)+(luoyi?1:0));
        if(damage&&!(p.kingdom&&g.edition==='mobile')&&windPreDamage(g,t,base))break;
        n=damage?divineWeather(g,t,base):base;
        const attacker=from==null?undefined:g.players[from].kingdom;
        if(n>0 && damage && attacker && (!attacker.headShown||!attacker.deputyShown) && hasPrinted(g,t.to,'名士')){
          if(!t.mingshiChecked && hiddenKingdomSlot(g,t.to,'名士')){
            push(g,{k:'kgTriggerWindow',seat:t.to,skills:['名士']},{...t,windPassed:true,mingshiChecked:true});break;
          }
          if(skill(g,t.to,'名士')){
            emit(g,{type:'skill',from:t.to,label:'名士'});
            if(--n<=0){targetResult(g,t.playId,t.targetKey,'prevented','名士防止伤害',t.to);break;}
          }
        }
        if(!n){targetResult(g,t.playId,t.targetKey,'prevented','大雾防止伤害',t.to);break;}
        if(damage&&n>0&&offerRenxin(g,t))break;
        if(damage&&t.name==='杀'&&t.wine>0&&isFameWarrior(g,t.to,'界高顺')&&skill(g,t.to,'禁酒')){
          n=Math.max(0,n-t.wine);emit(g,{type:'skill',from:t.to,label:'禁酒'});
          if(!n){targetResult(g,t.playId,t.targetKey,'prevented','禁酒抵消酒的增伤',t.to);break;}
        }
        if(damage&&t.name==='杀'&&p.flags.northDissent){n++;emit(g,{type:'skill',from:t.to,label:'众斥'})}
        if(damage&&t.nature==='fire'&&p.flags.frontierArmor>0&&skill(g,t.to,'御象')){n++;emit(g,{type:'skill',from:t.to,label:'御象'})}
        if(damage&&!t.ignoreArmor&&!g.turn.noArmor?.includes(t.to)&&!assaultIgnoresArmor(g,from,t.to)){
          const armor=p.equip.map(id=>g.cards[id].name);
          if(t.nature==='fire'&&(armor.includes('藤甲')||armor.includes('桐油百韧甲'))){
            n++;emit(g,{type:'equip',from:t.to,label:armor.includes('藤甲')?'藤甲':'桐油百韧甲'});
          }else if(n>1&&(armor.includes('白银狮子')||armor.includes('照月狮子盔'))){
            n=1;emit(g,{type:'equip',from:t.to,label:armor.includes('白银狮子')?'白银狮子':'照月狮子盔'});
          }
        }
        if(t.mouReduce&&--n<=0){targetResult(g,t.playId,t.targetKey,'prevented','空城防止伤害',t.to);break}
        if(damage) {
          for(const rule of frontier(g,'beforeHp'))if(rule.beforeHp && n>0)n=rule.beforeHp(g,t,n)
          if(n<=0){targetResult(g,t.playId,t.targetKey,'prevented','防止伤害',t.to);break}
        }
      }
      if(damage&&frontier(g,'defend').some(rule=>rule.defend?.(g,{...t,k:'frontierHit',n},n)))break
      const bone=damage&&from!==null&&!(g.mode==='kingdoms'&&g.edition==='mobile')&&skill(g,from,'狂骨')&&distance(g,from,t.to)<=1;
      const wineFace=damage&&skill(g,t.to,'酒诗')?{wineWasFaceDown:!!p.flags.flipped}:{};
      const hpLost=damage&&p.flags.frontierArmor?armorCost(g,t.to,n):n;
      p.hp-=hpLost;
      if(hpLost>0)for(const rule of frontier(g,'hpLost'))rule.hpLost?.(g,t,hpLost)
      if(g.edition==='mobile'&&damage&&n>0)p.flags.sufferedDamage=true
      if(damage&&n>0&&t.inkHit&&!t.transferred&&!t.chain)(g.turn.inkHits??={})[t.inkHit]=true
      if(damage&&n>0&&!t.chain&&from===g.active&&t.name==='杀'&&t.wine>0
        &&skill(g,from,'酒池')&&skillSourceId(g,from,'酒池')==='mobile:identity:284'){
        g.turn.jieJiuchiSafe=true;
      }
      if(damage&&n>0&&g.mode!=='kingdoms')fame2015Damage(g,t);
      if(damage&&skill(g,t.to,'忍戒'))p.flags.endurance=(p.flags.endurance??0)+n;
      if(damage)divineBattleDamage(g,from,t.to,n);
      if(damage)armyDamage(g,from,t.to,n);
      if(damage){thunderDamage(g,from,t.to,n);stealAfterDamage(g,from,t.to);if(t.name==='决斗'&&from!=null)recoverEquipment(g,from,t.to);}
      if(damage&&from!==null&&from!==t.to && skill(g,t.to,'武魂')){
        g.players[from].flags.nightmare=(g.players[from].flags.nightmare||0)+n;
        emit(g,{type:'skill',from:t.to,to:from,label:'武魂',amount:n});
      }
      emit(g,{type:damage?'damage':'status',from:from??undefined,to:t.to,label:damage?(t.name??'伤害'):'失去体力',amount:n,
        ...(damage&&t.nature?{nature:t.nature,chainOrigin:t.chain?t.chainOrigin:undefined}:{}),
        ...(t.playId===undefined?{}:{playId:t.playId,targetKey:t.targetKey})});
      if(damage)targetResult(g,t.playId,t.targetKey,'hit','受到'+n+'点伤害',t.to,from);
      log(g,p.name+(damage?' 受到'+(from==null?'无来源':g.players[from].name+'造成的'):' 失去')+n+(damage?'点伤害':'点体力')+'（'+p.hp+'/'+p.maxHp+'）。');
      if(damage){spreadElement(g,t,n);push(g,{...t,k:'forestSourceDamage',from,n},{...t,k:'afterDamage',from,n,hpLost,...wineFace});}
      if(damage&&g.edition==='mobile')oathHit(g,t,n)
      if(bone&&g.players[from!].heroId==='mobile:identity:615')push(g,{k:'mobileShiBone',seat:from})
      else if(bone && g.players[from!].hp<g.players[from!].maxHp)push(g,{k:'skillEvent',seat:from,name:'狂骨'},{k:'heal',to:from,n,from});
      if(p.hp<=0){
        if(g.edition==='mobile')failOath(g,t.to)
        if(p.kingdom){
          push(g,{k:'kgDyingStart',to:t.to,from,damage,reviewGift:t.reviewGift});
          break;
        }
        if(damage&&t.name==='黩武'&&from!=null){
          g.turn.duwuDisabled=true
          push(g,{k:'loseHp',to:from,n:1,name:'黩武'})
        }
        if(windDying(g,{k:'dying',to:t.to,from,reviewGift:t.reviewGift,savers:order(g,g.active),physicals:t.physicals??(t.card==null?[]:[t.card])}))break;
        emit(g,{type:'dying',from:from??undefined,to:t.to,label:'濒死'});
        log(g,p.name+' 进入濒死状态，依次求桃。');
        if(skill(g,g.active,'完杀'))emit(g,{type:'skill',from:g.active,to:t.to,label:'完杀'});
        push(g,{k:'dying',to:t.to,from,reviewGift:t.reviewGift,savers:order(g,g.active),physicals:t.physicals??(t.card==null?[]:[t.card])});
      }
      break;
    }
    case 'kgDyingStart':{
      const p=g.players[t.to];
      if(!p.alive||p.hp>0)break;
      const original={k:'dying',to:t.to,from:t.from,reviewGift:t.reviewGift,savers:order(g,g.active),kingdomDying:true,damage:t.damage};
      if(g.edition==='mobile'||!windDying(g,original))push(g,{k:'kgDyingAnnounce',original});
      break;
    }
    case 'kgDyingAnnounce':{
      const original:Task=t.original, {from,to}=original;
      const p=g.players[to];
      if(!p.alive||p.hp>0)break;
      emit(g,{type:'dying',from:from??undefined,to,label:'濒死'});
      log(g,p.name+' 进入濒死状态，依次求桃。');
      push(g,{k:'kgTriggerWindow',seat:g.active,skills:['完杀']},{k:'kgStartSaves',original});
      if(original.damage)kingdomDyingSkills(g,to,from,false);
      break;
    }
    case 'kgStartSaves':{
      if(g.players[t.original.to].hp>0)break;
      if(skill(g,g.active,'完杀'))emit(g,{type:'skill',from:g.active,to:t.original.to,label:'完杀'});
      push(g,t.original);break;
    }
    case 'dying':{
      const to:number=t.to,p=g.players[to],savers:number[]=t.savers;
      if(p.hp>0||!p.alive)break;
      if(!savers.length){if(!survivesWounds(g,to))checkDeath(g,t);break;}
      const saver=savers[0], bonus=saver!==to&&skillSourceId(g,to,'救援')!=='mobile:identity:235'&&skill(g,to,'救援')&&g.players[saver].faction==='吴';
      if(saver!==to&&saver!==g.active&&skill(g,g.active,'完杀')){
        push(g,{...t,savers:savers.slice(1)});break;
      }
      push(g,{k:'response',seat:saver,name:'桃',dyingSeat:to,prompt:'是否救 '+p.name+'（体力 '+p.hp+'）？',
        success:[...(bonus?[{k:'skillEvent',seat:to,to:saver,name:'救援'}]:[]),{k:'heal',to,from:saver,n:bonus?2:1},t],failure:[{...t,savers:savers.slice(1)}]});break;
    }
    case 'kgAfterSkill':{
      if(!g.players[t.to].alive||!canUseKingdomAfterSkill(g,t,t.afterSkill))break
      afterDamage(g,t);break
    }
    case 'afterDamage':afterDamage(g,t);break;
    case 'feedback':{
      const hand=g.players[t.from].hand;
      if(hand.length) push(g,{k:'moveHand',to:t.to,card:hand[Math.floor(random(g)*hand.length)]});break;
    }
    case 'ganglie':{
      if(effectiveSuit(g,t.to,t.card)==='红桃'||!g.players[t.from]?.alive)break;
      const hand=g.players[t.from].hand;
      const options=[opt('damage','受到一点伤害',{k:'damage',from:t.to,to:t.from,n:1,name:'刚烈'})];
      if(hand.filter(id=>!jileiLocked(g,t.from,id)).length>=2)options.push(opt('discard','弃置两张手牌',{k:'gangliePay',seat:t.from,ids:[]}));
      ask(g,t.from,'刚烈 · 选择结算方式',options,{skill:'刚烈'});break;
    }
    case 'gangliePay':{
      const ids:number[]=t.ids;
      if(ids.length===2){for(const id of ids)discard(g,id);break;}
      ask(g,seat,'刚烈 · 选择第 '+(ids.length+1)+' 张手牌',g.players[seat].hand.filter(id=>!ids.includes(id)&&!jileiLocked(g,seat,id)).map(id=>opt('card:'+id,label(g,id),{...t,ids:[...ids,id]})),{skill:'刚烈',selectedCards:ids});break;
    }
    case 'yiji':
      if(g.players[seat].alive)ask(g,seat,'是否发动遗计？',[opt('invoke',g.players[seat].kingdom?'遗计 · 查看并分配两张牌':'遗计 · 摸两张牌',{k:'yijiDraw',seat}),opt('pass','放弃发动')],{skill:'遗计'});
      bindKingdomDeclaration(g,seat,'遗计');break;
    case 'yijiDraw':
      emit(g,{type:'skill',from:seat,label:'遗计'});
      if(g.players[seat].kingdom){push(g,{k:'kgYijiLook',seat});break;}
      push(g,{k:'yijiGive',seat,ids:draw(g,seat,2)});break;
    case 'yijiGive':{
      const ids=(t.ids as number[]).filter(id=>g.players[seat].hand.includes(id));
      if(ids.length)ask(g,seat,'遗计 · 将牌交给其他角色或保留',[
        opt('keep','保留其余手牌'),
        ...ids.map(id=>opt('card:'+id,label(g,id),{k:'yijiWho',seat,card:id,ids}))],{skill:'遗计'});break;
    }
    case 'yijiWho':{
      const gifts:number[]=t.cards??[t.card]
      ask(g,seat,'遗计 · 选择接受者',order(g,nextSeat(g,seat)).filter(i=>i!==seat).map(i=>opt('target:'+i,g.players[i].name,
        {k:'moveHand',to:i,cards:gifts},{k:'yijiGive',seat,ids:t.ids.filter((id:number)=>!gifts.includes(id))})),{skill:'遗计',selectedCards:gifts});break;
    }
    default:return false;
  }
  return true;
}
