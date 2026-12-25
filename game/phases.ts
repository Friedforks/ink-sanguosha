import { frontier } from "./expansions/frontier"
import {mouRound,mou,usableStars} from './expansions/mobile-oaths'
import {poisonWindow} from './expansions/mobile-campaign'
import {clearZishu,jileiLocked} from './expansions/mobile-council'
import {godThunderOptions,campEnd,collectCamp,clearSteal} from './expansions/thunder-gods';
import {setFameFace} from './expansions/limit-fame-support'
import { mobileAidEnd } from './expansions/mobile-aid'
import {prepThunder,extraEnd,thunderOptions} from './expansions/thunder';
import { cardOptions } from './cards';
import { assaultExempt } from './expansions/limit-fame-warriors';
import { breakthroughDraw } from './expansions/mobile-breakthrough';
import { hiddenKingdomSlot, kingdomRevealOptions } from './kingdoms';
import { kingdomActiveOptions, kingdomHuoshuiOption, kingdomPairedDraw, kingdomPhaseSkills, scheduleKingdomSkill } from './kingdoms-generals';
import { identityMobileOptions, identityNewPlayPhase, identityStartTurn } from './expansions/identity-mobile';
import { archivePrepare } from './expansions/mobile-archives';
import { fame2015EndTasks } from './expansions/fame-2015';
import {shadowOptions,shadowDrawSkip,shadowEnd} from './expansions/shadow';
import {mountGodOptions,mountGodPrepare,phaseDrawCount} from './expansions/mountain-gods';
import {mountainOptions,mountainPrepare,mountainEnd} from './expansions/mountain';
import {windOptions} from './expansions/wind';
import { generalOptions } from './generals';
import {fireOptions,fireHandLimit} from './fire';
import {forestDraw,forestOptions} from './forest';
import {clearWeather,fireForestGodOptions} from './expansions/fire-forest-gods';
import {moveToHand, ask, discard, draw, emit, label, log, opt, order, nextSeat, push, random, remove, skill } from './shared';
import type { Game, Task } from './types';
import {nextTeamTurn} from './competition';
import { countIndulgence,countControl } from './match-report';

export function handlePhase(g:Game,t:Task):boolean {
  const seat:number=t.seat, p=g.players[seat];
  switch (t.k) {
    case 'startTurn': {
      delete p.flags.inkRival
      delete p.flags.inkString
      delete p.flags.lingrenGrant
      const lord=g.mode==='team3v3'?-1:g.competition?order(g,g.competition.first)[0]:g.mode==='kingdoms'?order(g,g.kingdomFirst??0)[0]:g.players.findIndex(p=>p.role==='主公');
      const beginRound=!t.extra&&(seat===lord||t.commandRound)&&g.edition==='mobile'&&g.players.some(p=>p.heroId==='mobile:identity:571'||p.flags.avatarSkill==='看破')
      if(!t.extra&&seat===lord && ++g.round>120){g.round=120;g.winner='和局';log(g,'达到 120 轮上限，本局和局。');break;}
      g.active=seat;g.turns++;g.turn={slashes:0,usedSlashDuringPlay:false};g.phase='准备阶段';
      if(t.returnTo!==undefined)g.turn.returnTo=t.returnTo;
      if(t.pendingExtras?.length)g.turn.pendingExtras=t.pendingExtras;
      clearWeather(g,seat);
      if(p.flags.flipped){push(g,{k:'nextTurn',seat});setFameFace(g,seat,false);log(g,p.name+' 翻回正面，跳过本回合。');emit(g,{type:'status',to:seat,label:'翻回正面，跳过回合'});if(beginRound)mouRound(g);break;}
      log(g,'第 '+g.round+' 轮 · '+p.name+(p.hero?'（'+p.hero+'）':'')+'的回合。');
      push(g,{k:'turnPreparation',seat});
      identityStartTurn(g,seat);
      if(p.kingdom)push(g,{k:'kgPrepare',seat});
      if(beginRound)mouRound(g);
      break;
    }
    case 'turnPreparation': {
      push(g,{k:'judgmentPhase',seat},{k:'drawPhase',seat},{k:'playPhase',seat},{k:'discardPhase',seat},{k:'endPhase',seat},{k:'nextTurn',seat});
      if(mou(g,seat,'火计')||mou(g,seat,'观星'))push(g,{k:'mobileMouPrepare',seat})
      else if(skill(g,seat,'观星')) push(g,{k:'stargazeOffer',seat});
      mountainPrepare(g,seat);
      if(p.maxHp<=0)break;
      mountGodPrepare(g,seat);
      if(p.maxHp<=0)break;
      kingdomPhaseSkills(g,seat,'prepare');
      prepThunder(g,seat);
      if(p.maxHp<=0)break;
      if(skill(g,seat,'洛神')) push(g,{k:'luoshen',seat});
      if(skill(g,seat,'英魂')&&p.hp<p.maxHp)push(g,{k:'forestSoul',seat});
      if(g.edition==='mobile'&&g.mode!=='kingdoms')archivePrepare(g,seat);
      break;
    }
    case 'judgmentPhase':
      if(p.alive && !t.windPassed && (skill(g,seat,'神速')||hiddenKingdomSlot(g,seat,'神速'))){push(g,{k:'windSpeed',seat});break;}
      if(p.alive){g.phase='判定阶段';push(g,...[...p.judge].reverse().map(card=>({k:'delayed',seat,card})));}
      break;
    case 'drawPhase': {
      if(!p.alive)break;
      if(g.turn.skipDraw){
        if(g.turn.shortageSkip?.seat===seat){countControl(g,g.turn.shortageSkip.from,seat,'drawSkips');delete g.turn.shortageSkip;}
        break;
      }
      g.phase='摸牌阶段';
      if(p.kingdom&&g.edition==='mobile'&&!t.kg24StudyDone&&(skill(g,seat,'恂恂')||hiddenKingdomSlot(g,seat,'恂恂'))){
        push(g,{k:'kg24Study',seat},{...t,kg24StudyDone:true});break
      }
      if(skill(g,seat,'通博'))push(g,{k:'mobileTongbo',seat});
      const singleLuoyi=g.mode==='team3v3'&&p.heroId==='mobile:kingdoms:19'
      const postDrawLuoyi=(!!p.kingdom||singleLuoyi)&&g.edition==='mobile';
      if(singleLuoyi&&postDrawLuoyi)push(g,{k:'kgGeneral',seat,name:'裸衣'})
      else if(postDrawLuoyi)scheduleKingdomSkill(g,seat,'裸衣');
      if(p.flags.campOwner!=null&&!g.turn.campDrew){g.turn.campDrew=true;draw(g,seat,1);}
      if(shadowDrawSkip(g,seat,t))break;
      if(!p.kingdom&&breakthroughDraw(g,seat))break;
      if(skill(g,seat,'七星'))push(g,{k:'godsStarSwap',seat,give:[],take:[]});
      if(skill(g,seat,'涉猎')){
        ask(g,seat,'是否以涉猎替代摸牌？',[opt('invoke','发动涉猎',{k:'windHunt',seat}),opt('pass','正常摸牌',{k:'draw',seat,n:phaseDrawCount(g,seat,2)})],{skill:'涉猎'});break;
      }
      if(kingdomPairedDraw(g,seat)||forestDraw(g,seat))break;
      if(g.edition==='mobile'&&g.mode!=='kingdoms'&&!p.flags.mobileGrain?.length&&skill(g,seat,'屯储')){
        ask(g,seat,'屯储 · 额外摸两张牌，随后可储粮？',[
          opt('yes','发动屯储',{k:'skillEvent',seat,name:'屯储'},{k:'draw',seat,n:phaseDrawCount(g,seat,4)},
            {k:'mobileProvisionPick',seat,name:'屯储',picked:[]}),
          opt('pass','正常摸牌',{k:'draw',seat,n:phaseDrawCount(g,seat,2)})
        ],{skill:'屯储'});
        break;
      }
      if(skill(g,seat,'弘援'))push(g,{k:'mobileHongyuan',seat,targets:[]});
      else if(skill(g,seat,'独进')){
        const extra=1+Math.floor(p.equip.length/2);
        ask(g,seat,'独进 · 是否额外摸'+extra+'张牌？',[
          opt('invoke','发动独进',{k:'skillEvent',seat,name:'独进'},{k:'draw',seat,n:phaseDrawCount(g,seat,2+extra)}),
          opt('pass','正常摸牌',{k:'draw',seat,n:phaseDrawCount(g,seat,2)}),
        ],{skill:'独进'});
      }else if(skill(g,seat,'双雄'))push(g,{k:'fireDoubleDraw',seat});
      else if(skill(g,seat,'突袭')&&g.players.some((v,i)=>i!==seat&&v.alive&&v.hand.length)) {
        ask(g,seat,'是否以突袭代替摸牌？',[opt('invoke','发动突袭',{k:'raidPick',seat,picks:[]}),opt('pass','正常摸两张牌',{k:'draw',seat,n:phaseDrawCount(g,seat,2)})],{skill:'突袭'});
      } else if(!postDrawLuoyi&&skill(g,seat,'裸衣')||!p.flags.westHeroism&&skill(g,seat,'英姿')){
        const luoyi=!postDrawLuoyi&&skill(g,seat,'裸衣');
        ask(g,seat,luoyi?'是否少摸一张，发动裸衣？':'是否发动英姿多摸一张？',[
          opt('invoke',luoyi?'发动裸衣':'发动英姿',{k:'drawSkill',seat,luoyi}),opt('pass','正常摸两张牌',{k:'draw',seat,n:phaseDrawCount(g,seat,2)})],{skill:luoyi?'裸衣':'英姿'});
      } else draw(g,seat,phaseDrawCount(g,seat,2));
      break;
    }
    case 'drawSkill':
      emit(g,{type:'skill',from:seat,label:t.luoyi?'裸衣':'英姿'});
      g.turn.luoyi=!!t.luoyi;draw(g,seat,phaseDrawCount(g,seat,t.luoyi?1:3));break;
    case 'raidPick': {
      const picks:number[]=t.picks;
      const targets=order(g,seat).filter(i=>i!==seat&&!picks.includes(i)&&g.players[i].hand.length);
      if(!targets.length||picks.length>=2){push(g,{k:'raidTake',seat,picks});break;}
      const options=targets.map(i=>opt('target:'+i,'突袭 '+g.players[i].name,{k:'raidPick',seat,picks:[...picks,i]}));
      if(picks.length) options.push(opt('done','只选择一人',{k:'raidTake',seat,picks}));
      ask(g,seat,'选择突袭目标',options,{skill:'突袭',selectedSeats:picks});break;
    }
    case 'raidTake': {
      const targets=order(g,seat).filter(i=>t.picks.includes(i));
      emit(g,{type:'skill',from:seat,to:targets[0],label:'突袭'});
      push(g,...targets.map(to=>({k:'raidOne',seat,to})));break;
    }
    case 'raidOne': {
      const hand=g.players[t.to].hand;
      if(!hand.length)break;
      const id=hand[Math.floor(random(g)*hand.length)];
      moveToHand(g,seat,id);
      log(g,p.name+' 突袭 '+g.players[t.to].name+'，获得一张手牌。');break;
    }
    case 'playPhase':
      identityNewPlayPhase(g);
      if(!p.alive) break;
      if(g.turn.skipPlay) {
        if(g.turn.indulgenceSkip?.seat===seat){
          countIndulgence(g,g.turn.indulgenceSkip.from,seat,'skipped');
          delete g.turn.indulgenceSkip;
        }
        break;
      }
      if(!t.windPassed && (skill(g,seat,'神速')||hiddenKingdomSlot(g,seat,'神速'))){push(g,{k:'windSpeed',seat,second:true});break;}
      g.phase='出牌阶段';g.turn.enteredPlay=true;
      push(g,{k:'play',seat});
      if(skill(g,seat,'壮誓'))push(g,{k:'mobileZhuangshi',seat,ids:[]})
      poisonWindow(g,seat);
      if(g.mode!=='kingdoms'&&skill(g,seat,'急攻'))push(g,{k:'fameJigong',seat});
      kingdomPhaseSkills(g,seat,'play');
      if(skill(g,seat,'龙怒'))push(g,{k:'divineDragon',seat});
      if(skill(g,seat,'军略'))push(g,{k:'divineArmyWindow',seat});
      if(skill(g,seat,'遗礼'))push(g,{k:'shadowGiftOrange',seat});break;
    case 'play': {
      if(!p.alive||g.turn.poxiEnd||g.turn.kingdomEndPlay)break;
      const build=()=>[...cardOptions(g,seat),...generalOptions(g,seat),...fireOptions(g,seat),...forestOptions(g,seat),
        ...fireForestGodOptions(g,seat),...windOptions(g,seat),...thunderOptions(g,seat),...godThunderOptions(g,seat),
        ...mountainOptions(g,seat),...shadowOptions(g,seat),...mountGodOptions(g,seat),...kingdomActiveOptions(g,seat)];
      const options=build();
      options.push(...kingdomRevealOptions(g,seat,options,build),...kingdomHuoshuiOption(g,seat),...identityMobileOptions(g,seat));

      for(const rule of frontier(g,'options'))rule.options?.(g,seat,options)
      for(const option of options) option.next.push({k:'play',seat});
      const end=opt('end','结束出牌',...(g.turn.assaultPhase?[{k:'fameEndAssault'}]:[]),...(skill(g,seat,'掣政')?[{k:'shadowBudget',seat}]:[]),...(p.hero==='界张飞'&&skill(g,seat,'替身')?[{k:'btEndPlay',seat}]:[]),...fame2015EndTasks(g,seat));
      if(skill(g,seat,'精策'))end.next.push({k:'mobileJingce',seat});
      if(g.turn.lihunTarget!=null)end.next.push({k:'mobileLihunEnd',seat});
      for(const rule of frontier(g,'endPlay'))rule.endPlay?.(g,seat,end.next)
      options.push(end);
      ask(g,seat,'出牌阶段 · 选择牌或技能',options);break;
    }
    case 'discardPhase':
      if(!p.alive)break;
      g.phase='弃牌阶段';
      if(skill(g,seat,'血裔')&&p.hand.length>p.hp&&fireHandLimit(g,seat)>p.hp)emit(g,{type:'skill',from:seat,label:'血裔'});
      if(skill(g,seat,'克己')&&!g.turn.usedSlashDuringPlay&&p.hand.length>p.hp)
        ask(g,seat,'是否发动克己跳过弃牌？',[opt('invoke','发动克己',{k:'skillEvent',seat,name:'克己'}),opt('pass','正常弃牌',{k:'discardLimit',seat},{k:'packAfterDiscard',seat})],{skill:'克己'});
      else push(g,{k:'discardLimit',seat},{k:'packAfterDiscard',seat});
      break;
    case 'packAfterDiscard':
      if(g.turn.phaseDiscards?.length){
        if(skill(g,seat,'溃诛'))push(g,{k:'shadowPunishMode',seat,n:g.turn.phaseDiscards.length});
        for(const i of order(g,g.active).reverse())if(i!==seat&&skill(g,i,'固政'))push(g,{k:'mountPolitics',seat:i,to:seat,cards:[...g.turn.phaseDiscards]});
      }
      break;
    case 'discardLimit': {
      const limit=fireHandLimit(g,seat);
      if(p.alive&&p.hand.length<=limit&&skill(g,seat,'琴音')&&!g.turn.qinyinAsked&&g.turn.phaseDiscards?.length>=2){
        push(g,{k:'godsMusic',seat});break;
      }
      if(!p.alive||p.hand.length<=limit)break;
      const legal=p.hand.filter(id=>!assaultExempt(g,seat,id)&&!jileiLocked(g,seat,id)&&!frontier(g,'exempt').some(rule=>rule.exempt?.(g,seat,id)))
      if(!legal.length)break
      if(t.batchRest?.length&&legal.includes(t.batchRest[0])){
        push(g,{k:'discardOne',seat,card:t.batchRest[0],batchRest:t.batchRest.slice(1)});break;
      }
      ask(g,seat,'手牌上限 '+limit+'（还需弃 '+Math.min(legal.length,p.hand.length-limit)+' 张）',
        legal.map(id=>opt('card:'+id,'弃置 '+label(g,id),{k:'discardOne',seat,card:id})));break;
    }
    case 'discardOne': if(skill(g,seat,'忍戒'))p.flags.endurance=(p.flags.endurance??0)+1;(g.turn.phaseDiscards??=[]).push(t.card);push(g,{k:'discardLimit',seat,batchRest:t.batchRest});discard(g,t.card);break;
    case 'endPhase':
      if(!p.alive)break;
      g.phase='结束阶段';
      if(g.edition==='mobile'&&g.mode!=='kingdoms')mobileAidEnd(g,seat);
      if(skill(g,seat,'困奋'))push(g,{k:'mobileKunfen',seat});
      kingdomPhaseSkills(g,seat,'end');
      if(skill(g,seat,'结营'))push(g,{k:'divineCamp',seat});
      if(skill(g,seat,'狂风'))push(g,{k:'godsWeather',seat,name:'狂风'},{k:'godsWeather',seat,name:'大雾'});
      mountainEnd(g,seat);shadowEnd(g,seat);
      extraEnd(g,seat);campEnd(g,seat);
      if(skill(g,seat,'据守'))push(g,{k:'windGuard',seat});
      if(skill(g,seat,'崩坏'))push(g,{k:'forestDecay',seat});
      if(!g.turn.mouTop&&usableStars(g,seat).length)push(g,{k:'mobileMouStars',seat,chosen:[]})
      if(g.turn.gazeAgain&&skill(g,seat,'观星')){
        delete g.turn.gazeAgain;
        push(g,{k:'stargazeOffer',seat});
      }
      if(skill(g,seat,'闭月')){
        const n=p.hero==='界貂蝉'&&!p.hand.length?2:1;
        ask(g,seat,'是否发动闭月？',[opt('invoke',n===2?'闭月 · 摸两张牌':'闭月 · 摸一张牌',{k:'skillEvent',seat,name:'闭月'},{k:'draw',seat,n}),opt('pass','放弃发动')],{skill:'闭月'});
      }
      break;
    case 'nextTurn': {
      if(!t.consecutiveChecked&&g.turn.consecutive?.length){push(g,{k:'mountConsecutive',killers:[...g.turn.consecutive],next:{...t,consecutiveChecked:true}});break;}
      collectCamp(g,seat);clearSteal(g,seat);
      for(const gift of g.turn.reviewGifts??[])if(g.players[gift.seat].alive&&g.players[gift.to].hand.includes(gift.card))draw(g,gift.seat,Math.max(0,4-g.players[gift.seat].hand.length));
      clearZishu(g)
      const next=order(g,g.turn.returnTo??nextSeat(g,seat))[0];
      const extra=[g.turn.extraTo,...(g.turn.extraQueue??[]),...(g.turn.pendingExtras??[])].filter(i=>i!==undefined&&g.players[i]?.alive);
      if(extra.length)push(g,{k:'startTurn',seat:extra[0],extra:true,returnTo:next,pendingExtras:extra.slice(1)});
      else if(g.mode==='team3v3')nextTeamTurn(g,g.turn.returnTo!==undefined?g.competition!.acted.at(-1)!:seat);
      else push(g,{k:'startTurn',seat:next});
      break;
    }
    default:return false;
  }
  return true;
}
