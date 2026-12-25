import { frontier } from "./expansions/frontier"
import { seatStatus } from './seat-status';
import { usesMobileGodZhaoyun } from './god-zhaoyun-version';
import {arrival,mobileDuel,openingHand} from './expansions/frontier/duel'
import {rememberDecision,describeCard} from './match-memory';
import {campStart,handleGodThunder} from './expansions/thunder-gods';
import {handlePicks} from './expansions/picks';
import {beforeThunder,handleThunder} from './expansions/thunder';
import { deck, heroesForRuleset, identityHero, type Ruleset } from './catalog';
import { isCompetitive, roleCounts, roleDeck, savedGameMode, validModeSize, type DraftMode, type TableMode } from './room-rules';
import {startCompetition,competitionTask,competitionView,teammateHand,seatDecision} from './competition';
import { militaryDeck } from './military-deck';
import { ruleVersion, type Edition } from './editions';
import { kingdomHero, kingdomDeck } from './kingdoms-catalog';
import { kingdomTiming } from './kingdoms-timing';
import { bindKingdomDeclaration, handleKingdom, kingdomView, startKingdomDraft } from './kingdoms';
import { handleIdentityMobile } from './expansions/identity-mobile';
import { stratagemHeal } from './expansions/mobile-fortune'
import {batchOption,cardBatch,validBatch} from './multi-cards';
import { handleCard } from './cards';
import { handleKingdomGeneral, scheduleKingdomSkill } from './kingdoms-generals';
import {handleShadow} from './expansions/shadow';
import {handleMountainGod} from './expansions/mountain-gods';
import {handleMountain,mountainPhase} from './expansions/mountain';
import {handleWind,wounds} from './expansions/wind';
import {handleShadowGod} from './expansions/shadow-gods';
import {handleFire} from './fire';
import {handleMilitary} from './military';
import {handleFireForestGod} from './expansions/fire-forest-gods';
import {handleForest} from './forest';
import { finalReport, newMatchStats } from './match-report';
import { handleGeneral } from './generals';
import { handlePhase } from './phases';
import { finishPendingBurials, handleReaction } from './reactions';
import { closePlay, snapshot, startTarget, targetResult } from './resolution';
import {moveToHand, discard, draw, emit, log, opt, order, nextSeat, push, remove, shuffled, skill, skillChanges } from './shared';
import type { Game, Player, Task } from './types';
import { currentStargaze, validStargaze, type DecisionView } from './skill-ui';
export type { Game } from './types';

export function createGame(names: string[], seed?: number,ruleset:Ruleset='standard',draftMode:DraftMode='random',mode:TableMode='identity',initialDecisionCounter=0,seasonPool?:Game['seasonPool'],edition?:Edition): Game {
  if(!validModeSize(mode,names.length))throw new Error('当前玩法不支持该人数');
  if(isCompetitive(mode))draftMode='random';
  if(mode==='duel1v1')ruleset='standard';
  const identities = mode==='kingdoms'||isCompetitive(mode)?[]:roleDeck(names.length);
  const military=[...deck,...militaryDeck];
  const physical=mode==='kingdoms'?kingdomDeck:mode==='standard'?deck:mode==='duel1v1'?military.filter(c=>c.name!=='闪电'):military;
  const g: Game = {
    ...(mode==='kingdoms'?{}:{godZhaoyunVersion:'mobile'}),...(seasonPool?{seasonPool}:{}),
    ...(edition==='mobile'?{poolRevision:2 as const}:{}),
    mode,players: [], cards: physical.map((c,i)=>({...c,id:i})), pile: [], discard: [], table: [], stack: [],
    ...(edition?{edition,ruleVersion:ruleVersion(edition)}:{}),memory:{start:'deal',archived:0,rows:[]},ruleset:draftMode==='free'&&ruleset!=='all'?'expansion':ruleset,draftMode, active: 0, phase:'选将', round:0, turns:0, turn:{}, counter:initialDecisionCounter,
    rng: ((seed ?? 1) >>> 0) || 0x9e3779b9, secureRandom:seed===undefined,
    log:[], winner:null, decision:null, lastCard:null, stats:newMatchStats(names.length,null),
  };
  const roles = shuffled(g,identities);
  g.players=names.map((name,i):Player=>({
    name, hero:'', faction:'', gender:'', hp:0, maxHp:0, alive:true, role:roles[i]??'',
    hand:[],equip:[],judge:[],flags:{},
  }));
  g.pile=shuffled(g,g.cards.map(c=>c.id));
  if(mode==='kingdoms'){startKingdomDraft(g);return settle(g);}
  if(isCompetitive(mode)){g.draftMode='random';startCompetition(g);return settle(g)}
  const lord = roles.indexOf('主公');
  g.active=lord;
  log(g,g.players[lord].name+' 担任主公，开始选将。');
  push(g,...order(g,lord).map(seat=>({k:'draft',seat})),{k:'deal'},{k:'startTurn',seat:lord});
  return settle(g);
}

function common(g: Game,t: Task): boolean {
  switch(t.k) {
    case 'useTargetStart':startTarget(g,t.playId,t.targetKey);break;
    case 'useTargetResult': {
      const dead=t.to!==undefined && !g.players[t.to]?.alive;
      targetResult(g,t.playId,t.targetKey,dead?'skipped':t.result,dead?'目标已阵亡':t.label);break;
    }
    case 'useFinish':closePlay(g,t.playId);break;
    case 'draft': {
      const free=heroesForRuleset(g.ruleset,g.edition,g.poolRevision??1).filter(h=>!g.seasonPool?.heroes.includes(h.name)&&
        !g.players.some(p=>p.heroId&&h.heroId?p.heroId===h.heroId:p.hero===h.name));
      let pool=free;
      if(g.draftMode!=='free'){
        if(g.players[t.seat].role==='主公'){
          const lordSkill=(h:typeof free[number])=>h.skills.some(skill=>skill.description.includes('主公技'));
          pool=[...free.filter(lordSkill),...shuffled(g,free.filter(h=>!lordSkill(h))).slice(0,2)];
        }else pool=free.filter(h=>{
          const offered=g.players[t.seat].flags.draft as string[]
          return offered.includes(h.heroId??h.name)||offered.includes(h.name)
        });
      }
      // Preserve legacy action tokens for unique names. Two prints with the same
      // display name must never resolve to the same action or continuation.
      const nameCounts=new Map<string,number>();
      for(const h of pool)nameCounts.set(h.name,(nameCounts.get(h.name)??0)+1);
      g.decision={id:String(++g.counter),seat:t.seat,prompt:'选择你的武将',options:pool.map(h=>{
        const key=h.heroId&&nameCounts.get(h.name)!>1?h.heroId:h.name;
        return opt('hero:'+key,h.name,{k:'pickHero',seat:t.seat,hero:h.name,...(h.heroId?{heroId:h.heroId}:{})})
      })};
      break;
    }
    case 'pickHero': {
      const heroes=heroesForRuleset(g.ruleset,g.edition,g.poolRevision??1),p=g.players[t.seat],h=heroes.find(v=>t.heroId?v.heroId===t.heroId:v.name===t.hero)!;
      if(h.heroId){p.heroId=h.heroId;p.edition=h.edition}
      p.hero=h.name; p.faction=h.faction; p.gender=h.gender;
      p.hp=p.maxHp=h.hp+(p.role==='主公'?1:0);
      if(h.name==='神甘宁')p.hp-=3;
      if(h.faction==='神'||h.faction==='魔')push(g,{k:'divineFaction',seat:t.seat});
      if (p.role==='主公') {
        log(g,p.name+' 以 '+p.hero+' 出任主公。');
        if(g.draftMode==='free')break;
        const pool=shuffled(g,heroes.filter(v=>v!==h&&!g.seasonPool?.heroes.includes(v.name)));
        for(const i of order(g,nextSeat(g,t.seat)).filter(i=>i!==t.seat))
          g.players[i].flags.draft=pool.splice(0,3).map(v=>v.heroId??v.name);
      } else if(g.draftMode==='free')log(g,p.name+' 锁定了 '+p.hero+'。');
      else delete p.flags.draft;
      break;
    }
    case 'divineFaction':
      g.decision={id:String(++g.counter),seat:t.seat,prompt:(g.players[t.seat].faction==='魔'?'魔将':'神将')+' · 选择本局势力',options:['魏','蜀','吴','群'].map(faction=>opt('faction:'+faction,faction,{k:'setFaction',seat:t.seat,faction}))};break;
    case 'setFaction': g.players[t.seat].faction=t.faction;break;
    case 'deal':
      if(g.draftMode==='free')g.phase='发牌阶段';
      for(const p of g.players)if(p.hero==='神刘备')p.flags.chained=true;
      campStart(g);
      for (const i of order(g,g.active)) {
        log(g,g.players[i].name+' 选择了 '+g.players[i].hero+'。');
        const extra=skill(g,i,'巨贾')?g.players[i].maxHp:0;
        if(extra)emit(g,{type:'skill',from:i,label:'巨贾',amount:extra});
        draw(g,i,(g.mode==='team2v2'&&i===3?5:openingHand(g,i))+extra);
      }
      for(const seat of order(g,g.active).reverse()){
        if(mobileDuel(g))arrival(g,seat)
        if(g.players[seat].hero==='神吕布')g.players[seat].flags.rage=2;
        if(g.players[seat].hero==='神诸葛亮'&&!g.players[seat].flags.silenced)push(g,{k:'godsFirstStars',seat});
      }
      for(const seat of order(g,g.active).reverse()){
        if(g.players[seat].hero==='陆绩')g.players[seat].flags.oranges=3;
        if(g.players[seat].hero==='卢植'&&!g.players[seat].flags.silenced)push(g,{k:'draw',seat,n:1},{k:'shadowRen',seat});
      }
      for(const seat of order(g,g.active).reverse())if((g.players[seat].hero==='左慈'||g.players[seat].heroId==='mobile:identity:294')&&!g.players[seat].flags.silenced)push(g,{k:'mountFirstAvatar',seat});
      if(g.edition==='mobile'&&g.mode!=='kingdoms')for(const seat of order(g,g.active).reverse())
        if(skill(g,seat,'先辅'))push(g,{k:'mobileXianfu',seat})
      break;
    case 'finishCard':
      if (g.table.includes(t.card)) discard(g,t.card);
      break;
    case 'draw':
      if (g.players[t.seat]?.alive) draw(g,t.seat,t.n);
      break;
    case 'discard':
      for(const id of t.cards ?? [t.card]) discard(g,id);
      break;
    case 'moveHand':
      if(g.players[t.to]?.alive) {
        for(const id of t.cards?new Set<number>(t.cards):[t.card]) {moveToHand(g,t.to,id);}
      }
      break;
    case 'heal': {
      const p=g.players[t.to];
      if (p?.alive && p.hp<p.maxHp) {
        const n=Math.min(t.n,p.maxHp-p.hp);
        const uncovered=p.kingdom?Math.max(0,1-p.hp-wounds(g,t.to).length):0;
        p.hp+=n; log(g,p.name+' 回复 '+n+' 点体力（'+p.hp+'/'+p.maxHp+'）。');
        if(p.kingdom||g.edition==='mobile')for(let point=0;point<n;point++)scheduleKingdomSkill(g,t.to,'淑慎');
        if(wounds(g,t.to).length&&n>uncovered)push(g,{k:'windRecoverWound',seat:t.to,n:n-uncovered});
        emit(g,{type:'heal',label:'回复体力',from:t.from??undefined,to:t.to,amount:n});
        stratagemHeal(g,t.to,n,t.xianfuVisited)
        if(p.hp>0&&p.flags.mobileJuejingDying){
          delete p.flags.mobileJuejingDying;
          if(skill(g,t.to,'绝境')){emit(g,{type:'skill',from:t.to,label:'绝境'});draw(g,t.to,1);}
        }
        targetResult(g,t.playId,t.targetKey,'resolved','回复'+n+'点体力',t.to);
      }else if(p?.alive)targetResult(g,t.playId,t.targetKey,'resolved','体力已满',t.to);
      break;
    }
    case 'lianying': case 'lostEquip': {
      if (!g.players[t.seat].alive) break;
      const name=t.k==='lianying'?'连营':'枭姬',n=t.k==='lianying'?1:2;
      g.decision={id:String(++g.counter),seat:t.seat,prompt:'是否发动'+name+'摸'+n+'张牌？',
        skillContext:{skill:name},
        options:[opt('invoke','发动'+name,{k:'skillEvent',seat:t.seat,name},{k:'draw',seat:t.seat,n}),opt('pass','放弃发动')]};
      if(name==='枭姬')bindKingdomDeclaration(g,t.seat,name);
      break;
    }
    case 'skillEvent': emit(g,{type:'skill',from:t.seat,to:t.to,label:t.name}); break;
    case 'message': log(g,t.text); break;
    default:return false;
  }
  return true;
}

/** Drain only automatic tasks. The complete paused stack survives JSON storage and reconnects. */
import { observeChanges } from './expansions/frontier/far/observer'
export function settle(g: Game): Game {
  let n=0;
  while (!g.winner && !g.decision && g.stack.length) {
    if (++n>5000) throw new Error('规则结算未收束');
    const t=g.stack.pop()!;
    try {
    if(frontier(g,'handle').some(rule=>rule.handle?.(g,t)))continue;
    if(g.competition&&competitionTask(g,t))continue;
    if(t.k==='dying'&&usesMobileGodZhaoyun(g)&&skill(g,t.to,'绝境')){
      const p=g.players[t.to];
      if(p.hp<=0&&!p.flags.mobileJuejingDying){
        p.flags.mobileJuejingDying=true;push(g,t);
        emit(g,{type:'skill',from:t.to,label:'绝境'});draw(g,t.to,1);continue;
      }
    }
    if(g.mode==='kingdoms')g.turn.kgTaskSerial=(g.turn.kgTaskSerial??0)+1;
    if(handleKingdom(g,t)||handleKingdomGeneral(g,t)||(g.mode==='kingdoms'&&kingdomTiming(g,t))||handleIdentityMobile(g,t))continue;
    if(handleGodThunder(g,t)||beforeThunder(g,t)||handleThunder(g,t)||handlePicks(g,t))continue;
    if(mountainPhase(g,t)||handleMountain(g,t)||handleShadow(g,t)||handleMountainGod(g,t))continue;
    if (!(common(g,t)||handlePhase(g,t)||handleReaction(g,t)||handleGeneral(g,t)||handleCard(g,t)||handleFire(g,t)||handleMilitary(g,t)||handleForest(g,t)||handleFireForestGod(g,t))) {
      if(!handleWind(g,t)&&!handleShadowGod(g,t))throw new Error('未知结算 '+t.k);
    }
    } finally {
      if(g.edition==='mobile'&&!g.winner&&g.mode!=='kingdoms'&&g.turns)observeChanges(g)
    }
  }
  if(g.winner) {
    if(g.poolRevision===2)finishPendingBurials(g);
    while(g.resolutionStack?.length)closePlay(g,g.resolutionStack.at(-1)!.id,true);
    g.stack=[];g.decision=null;g.phase='已结束';
  }
  return g;
}

export function getDecision(g: Game,seat?:number|null):DecisionView|null {
  const d=seatDecision(g,seat);
  return d ? {id:d.id,seat:d.seat,prompt:d.prompt,options:d.options.map(({id,label,next})=>{
    if((g.mode==='team3v3'||mobileDuel(g))&&g.edition==='mobile'&&g.competition){
      const slot=id.startsWith('pick-general:')?g.competition.pool[next[0]?.idx]:undefined
      const hero=slot?.open?slot.hero:id.startsWith('hero:')?next[0]?.hero:undefined
      if(hero)return {id,label,heroId:slot?.heroId??identityHero(hero,g.edition)?.heroId}
    }
    if(g.edition&&(id.startsWith('hero:')||id.startsWith('kgHero:'))){
      const heroId=id.startsWith('kgHero:')?kingdomHero(id.slice(7),g.edition)?.heroId:next[0]?.heroId
      if(heroId)return {id,label,heroId}
    }
    const match=/^(?:seat|target):(\d+)$/.exec(id);
    return match?{id,label,targetSeat:Number(match[1])}:{id,label};
  })} : null;
}

/** Commit a human's complete drag-and-drop arrangement in one decision and one storage transaction. */
export function arrangeStargaze(g:Game,seat:number,decisionId:string,layout:unknown):boolean {
  const d=g.decision;
  if(g.winner||!d||d.seat!==seat||d.id!==decisionId)return false;
  const current=currentStargaze(g);
  if(!current||!validStargaze(current,layout))return false;
  rememberDecision(g,seat,'观星 · 堆顶 '+layout.top.map(id=>describeCard(g,id)).join('、')+' / 堆底 '+layout.bottom.map(id=>describeCard(g,id)).join('、'),[...current.top,...current.bottom]);
  g.decision=null;
  push(g,{k:'arrange',seat,ids:[],top:[...layout.top],bottom:[...layout.bottom]});
  settle(g);
  return true;
}

export function act(g:Game,seat:number,decisionId:string,optionId:string):Game {
  const d=seatDecision(g,seat);
  if (!d || d.seat!==seat || d.id!==decisionId || g.winner) throw new Error('选择已过期或未轮到该座位');
  const choice=d.options.find(o=>o.id===optionId);
  if(!choice) throw new Error('当前选择无效');
  g.decision=d;
  const stars=currentStargaze(g);
  rememberDecision(g,seat,choice.label,stars?[...stars.top,...stars.bottom]:[]);
  g.decision=null;
  push(g,...choice.next);
  return settle(g);
}

/** Validate the complete selection before touching the live board. An interrupt can pause the queued effect. */
export function applyCardBatch(g:Game,seat:number,decisionId:string,ids:unknown):Game|null {
  const current=g.decision;
  if(g.winner||!current||current.id!==decisionId||current.seat!==seat)return null;
  const batch=cardBatch(g);
  if(!batch||!validBatch(batch.ui,ids))return null;
  const next=structuredClone(g),t=batch.task,kind=batch.kind;
  const selected=(group:string)=>ids.filter(id=>batch.ui.cards.find(c=>c.id===id)?.group===group);
  let task:Task|undefined;
  if(kind==='eastSelect'||kind==='eastBatch'){
    task={...t.then,picks:[...t.picks.slice(0,-1),...ids]}
  }else if(kind==='westSelect'){
    task={...t.next,selected:[...t.selected.slice(0,-1),...ids]}
  }else if(kind==='northSelect'){
    task={...t.then,picked:[...t.picked.slice(0,-1),...ids]}
  }else if(kind==='cardExtract'){
    const first=ids[0]<0?current.options.find(o=>o.id==='hand'):batchOption(next,ids[0]);
    if(!first)return null;
    task={...first.next[0],batchRest:ids.slice(1)};
  }else if(kind==='discardOne'||kind==='packDiscardOne'||kind==='packAdjust'){
    task={...batchOption(next,ids[0])!.next[0],batchRest:ids.slice(1)};
  }else if(kind==='stars'){
    task={...t,k:'godsSwapApply',give:[...t.give.slice(0,-1),...selected('手牌')],take:[...t.take,...selected('星')]};
  }else if(kind==='books'){
    task={k:'mobileBookSwap',seat,give:[...t.give,...selected('手牌或装备')],take:[...t.take,...selected('书')]};
  }else if(kind==='rong'){
    task={k:'tSwapRong',seat,used:t.used,batchPairs:selected('荣').map((id,i)=>[id,selected('手牌')[i]])};
  }else if(kind==='yijiWho'){
    task={...t,cards:ids};
  }else if(kind==='godsWeather'){
    task={...t,ids:[...t.ids.slice(0,-1),...ids],batch:true,paying:false};
  }
  if(task){
    rememberDecision(next,seat,batch.ui.label+' '+ids.map(id=>id<0?'随机手牌':describeCard(next,id)).join('、'),ids.filter(id=>id>=0));
    next.decision=null;push(next,task);
    return settle(next);
  }
  for(const id of ids){
    const d=next.decision;
    const option=batchOption(next,id);
    if(!d||d.seat!==seat||!option)return null;
    const step=option.next[0];
    if(step.k!==kind&&!(kind==='fireArrows'&&step.k==='cardSelect'&&step.conversion==='乱击')&&
      !(kind==='cardSpear'&&step.k==='cardSelect'&&option.id.startsWith('spear:')))return null;
    act(next,seat,d.id,option.id);
  }
  // Some costs have a separate "done" after selecting a subset. Only consume that exact continuation.
  const done=next.decision?.options.find(o=>o.id==='done')?.next[0];
  if(next.decision?.seat===seat&&((kind==='genBuild'&&t.s==='制衡'&&done?.k==='genBuild'&&done.s==='制衡'&&done.paid)
    ||(kind==='mountSoul'&&done?.k==='mountSoul'&&done.finish)
    ||(kind==='mobileProvisionPick'&&done?.k==='mobileProvisionApply'&&done.name===t.name)
    ||(kind==='mobileStratagemPay'&&done?.k==='mobileStratagemPaid'&&done.name===t.name&&done.seat===seat)
    ||(kind==='mobileBenyuCost'&&done?.k==='mobileBenyuStrike'&&done.seat===seat)
    ||(kind==='mobileArchivePick'&&done?.k==='mobileArchivePay'&&done.name===t.name)
    ||(kind==='tStored'&&done?.k==='tReserveNotify')))act(next,seat,next.decision.id,'done');
  return next;
}

export function view(g:Game,seat:number|null,omniscient=false) {
  const godZhaoyunEdition=usesMobileGodZhaoyun(g)?'mobile' as const:'mountain' as const;
  const resolution=g.resolutionStack?.at(-1)??g.lastResolution;
  return {
    ...(g.mode==='kingdoms'&&seat!=null&&g.phase==='选将'&&g.players[seat]?.flags.kingdomDraft?{kingdomCandidates:[...g.players[seat].flags.kingdomDraft] as string[]}:{}),
    ...(g.edition?{edition:g.edition,ruleVersion:g.ruleVersion}:{}),competition:competitionView(g,seat,omniscient),mode:savedGameMode(g),...(g.mode!=='kingdoms'?{godZhaoyunEdition}:{}),ruleset:g.ruleset??'standard',draftMode:g.draftMode??'random',roleCounts:g.mode==='kingdoms'||g.competition?undefined:roleCounts(g.players.length),active:g.active, phase:g.phase, round:g.round, log:[...g.log],winner:g.winner,
    events:(g.events??[]).map(e=>({...e,...(e.targets?{targets:[...e.targets]}:{}),...(e.order?{order:[...e.order]}:{}),
      ...(e.swapCounts?{swapCounts:[...e.swapCounts] as [number,number]}:{})})),
    reveals:(g.reveals??[]).map(row=>({...row,cards:row.cards.map(card=>({...card})),...(row.captions?{captions:[...row.captions]}:{})})),
    ...(g.winner?{report:finalReport(g)}:{}),
    resolution:resolution?snapshot(resolution):null,resolutionStack:(g.resolutionStack??[]).map(snapshot),
    deckCount:g.pile.length,discardCount:g.discard.length,lastCard:g.lastCard==null?null:{...g.cards[g.lastCard]},
    lastPlay:g.lastPlay?{...g.lastPlay,targets:[...g.lastPlay.targets]}:null,
    ...(g.tableOrder?{tableOrder:[...g.tableOrder]}:{}),
    players:g.players.map((p,i)=>{
      const self=i===seat, known=omniscient||self||!!g.winner;
      const kingdom=kingdomView(p,known);
      const {statuses,skillState}=seatStatus(g,i,known);
      const showHero=g.phase!=='选将'||known||p.role==='主公'||g.draftMode==='free';
      const concealedFaction=g.phase==='选将'&&g.draftMode==='free'&&!known&&p.hero;
      return {
        ...(showHero&&p.heroId&&!p.kingdom?{heroId:p.heroId,edition:g.edition}:{}),seat:i,name:p.name,hero:showHero?p.hero:'',faction:concealedFaction?heroesForRuleset(g.ruleset,g.edition,g.poolRevision??1).find(h=>h.name===p.hero)!.faction:showHero?p.faction:'',gender:showHero?p.gender:'',
        ...(kingdom?{kingdom}:{}),
        ...(p.flags.flipped?{flipped:true}:{}),...(p.flags.chained?{chained:true}:{}),
        ...(typeof p.flags.rage==='number'?{rage:Number(p.flags.rage)}:{}),...(p.flags.stars?{starCount:p.flags.stars.length}:{}),
        ...(p.flags.fogFrom?.length?{fog:true}:{}),...(p.flags.galeFrom?.length?{gale:true}:{}),
        ...(wounds(g,i).length?{wounds:wounds(g,i).map(id=>({...g.cards[id]}))}:{}),
        ...(p.flags.nightmare?{nightmare:p.flags.nightmare}:{}),
        ...(p.flags.silenced?{silenced:true}:{}),
        ...(showHero?skillChanges(g,i):{}),...(!p.kingdom&&godZhaoyunEdition==='mountain'?{godZhaoyunEdition}:{}),
        ...(statuses.length?{statuses,skillState}:{}),
        ...(p.flags.army?{army:p.flags.army}:{}),
        hp:showHero?p.hp:0,maxHp:showHero?p.maxHp:0,alive:p.alive,handCount:p.hand.length,
        ...(known||g.competition||!p.alive||p.role==='主公'||(kingdom&&p.role)?{role:p.role}:{}),
        ...(known||teammateHand(g,seat,i)?{hand:p.hand.map(id=>({...g.cards[id]}))}:{}),
        equip:p.equip.map(id=>({...g.cards[id]})),
        judge:p.judge.map(id=>{
          const card=g.cards[id], delayed=p.flags.delayedAs?.[id];
          return {...card,...(delayed&&delayed!==card.name?{name:delayed,printedName:card.name}:{})};
        }),
      };
    }),
  };
}
