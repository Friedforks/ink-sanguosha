import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, opt, order, push, red, skill } from '../../../shared'
import { canSlash, inAttackRange, targets } from '../../../cards'
import { targetResult } from '../../../resolution'
import { chooseCard, chooseSeat } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, grant, off, pay, pile, selectMany, slash, spent, storeCards } from '../west/core'

import { spendTurn, usedTurn, take, batchGain } from './common'

import { movableCards } from '../east/common'
import { movable } from '../../mountain'

const contenders=(g:Game,s:number)=>order(g,s).filter(i=>g.players[i].hand.length&&!skill(g,i,'谦节'))
const reach=(g:Game,s:number)=>others(g,s).filter(i=>inAttackRange(g,s,i))
function secret(g:Game,t:Task){
  const {a,b,hidden,seat,first}=t,who=first==null?a:b
  const option=(id:number)=>first==null?{...t,first:id}:{k:'fireContestReveal',seat:a,to:b,name:'间计',first,second:id,after:{k:'farSecretDone',seat,hidden,a,b}}
  const opts=g.players[who].hand.map(id=>opt('card:'+id,label(g,id),option(id)))
  if(who!==seat)opts.push(opt('secret','改用杨弘暗选的牌',option(hidden)))
  ask(g,who,'间计 · 秘密选择拼点牌',opts,{skill:'间计'})
  g.decision!.privateToActor=true
}
function shift(g:Game,s:number){
  if(!owns(g,s,611,'远谟')||usedTurn(g,s,'远谟')>=2)return
  const opts=movableCards(g).map(({owner,card})=>opt('move:'+card,g.players[owner].name+' · '+label(g,card),{k:'farMoveAim',seat:s,owner,card}))
  if(opts.length)ask(g,s,'远谟 · 选择场上的牌',[...opts,opt('pass','放弃')],{skill:'远谟'})
}
function record(g:Game,s:number,key:string,n:number){
  const marks=g.turn.farKarma??={}
  const scores=marks[key]??={}
  scores[s]=(scores[s]??0)+n
}
function karmic(g:Game,s:number,key:string,hue:boolean){
  const scores=g.turn.farKarma?.[key]
  if(!scores?.[s]||scores[s]!==Math.max(...Object.values(scores) as number[]))return
  const id=g.pile.findLast(id=>red(g,id)===hue)
  if(id!=null){storeCards(g,s,'业',[id]);event(g,s,'浮图')}
}
const bank=(g:Game,s:number,hue:boolean)=>pile(g,s,'业').filter(id=>red(g,id)===hue)
const protectedHand=(g:Game,s:number,id:number)=>!!g.players[s].flags.farPure?.includes(red(g,id,s))&&skill(g,s,'佛宗',true)
function grounds(g:Game,s:number){
  const min=Math.min(...order(g,s).map(i=>g.players[i].hp))
  return contenders(g,s).filter(i=>i!==s&&(g.players[i].hp===min||i===g.active))
}
function chooseGround(g:Game,t:Task){
  const {seat}=t
  const black=bank(g,seat,false).length,crimson=bank(g,seat,true).length
  const pick=(hues:boolean[])=>({k:'farPureAim',seat,hues,targets:[]})
  const opts=[]
  if(black)opts.push(opt('black','取黑业 · 伤害'+black,pick([false])))
  if(crimson)opts.push(opt('red','取红业 · 上限及回复'+crimson,pick([true])))
  if(black===crimson&&black>=2)opts.push(opt('both','背水 · 依次执行两项',pick([false,true])))
  ask(g,seat,'净土 · 限定技',[...opts,opt('pass','取消')],{skill:'净土'})
}
function applyKarma(g:Game,t:Task){
  const {seat,hues,targets}=t,p=g.players[seat]
  p.flags.farPure=hues
  event(g,seat,'净土')
  const jobs:Task[]=[]
  for(const [i,hue] of hues.entries()){
    const ids=bank(g,seat,hue),n=ids.length,to=targets[i]
    batchGain(g,seat,ids)
    jobs.push(hue?{k:'farPureHeal',seat,to,n}:{k:'damage',from:seat,to,n,name:'净土'})
  }
  push(g,...jobs,{k:'farPureAwaken',seat})
}
export const temple:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,611,'间计')&&!spent(g,'间计')&&g.players[s].hand.length&&contenders(g,s).length>=2)
      action(opts,s,'间计','密选手牌并指定拼点双方','farSecret')
    if(owns(g,s,621,'净土')&&!g.players[s].flags.farPure&&pile(g,s,'业').length)
      action(opts,s,'净土','选择取回的业并执行效果','farPure')
  },
  event(g,e){
    if(e.type!=='heal'&&e.type!=='damage'||!g.players.some((p,i)=>p.heroId==='mobile:identity:621'||p.flags.gainedSkills?.includes('浮图')||p.flags.avatarSkill==='浮图'))return
    if(e.type==='damage'&&g.phase==='出牌阶段')g.turn.farWounded=true
    if(e.from!=null)record(g,e.from,e.type,e.amount??1)
  },
  defend(g,t){
    const s=t.to,ids=pile(g,s,'业')
    if(t.farKarmic||!owns(g,s,621,'浮图')||!ids.length)return false
    const opts=ids.map(id=>opt('card:'+id,'移去'+label(g,id),{k:'farKarmaSpend',seat:s,card:id,next:t}))
    ask(g,s,'浮图 · 移去一张业以防止伤害',[...opts,opt('pass','不防止',{...t,farKarmic:true})],{skill:'浮图'})
    return true
  },
  exempt(g,s,id){return protectedHand(g,s,id)},
  limit(g,s){return g.players[s].flags.farPure?g.players[s].hand.filter(i=>protectedHand(g,s,i)).length:0},
  endPlay(g,s,steps){
    if(g.turn.farWounded)return
    for(const seat of order(g,s))if(owns(g,seat,621,'劫辨')&&grounds(g,seat).length&&
      !skill(g,seat,'谦节')&&(g.players[seat].hand.length||pile(g,seat,'业').length))steps.push({k:'farKarmaFight',seat})
  },
  status(g,s,_,add){
    const hues=g.players[s].flags.farPure
    if(hues)add({id:'farPure',label:'净土',detail:'已取得'+hues.map((b:boolean)=>b?'红':'黑').join('、')+'业。'})
  },
  handle(g,t){
    const {seat,from,to,card,owner,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'turnPreparation':case 'afterDamage':{
        const s=t.k==='turnPreparation'?seat:to
        if(!owns(g,s,611,'远谟')||usedTurn(g,s,'远谟')>=2)return false
        return before(g,t,'farSecretSeen',{k:'farMove',seat:s})
      }
      case 'farMove':shift(g,seat);break
      case 'farMoveAim':
        chooseSeat(g,seat,'远谟','移入谁的区域？',movable(g,owner,card),{...t,k:'farMoveDo'});break
      case 'farMoveDo':
        spendTurn(g,seat,'远谟');event(g,seat,'远谟',owner)
        push(g,{k:'mountMoveCommit',seat,to,owner,card},{...t,k:'farMoveCheck',inRange:reach(g,owner)})
        break
      case 'farMoveCheck':{
        const n=Math.min(5,t.inRange.filter((i:number)=>!inAttackRange(g,owner,i)).length)
        if(n&&g.players[owner].alive)ask(g,seat,'远谟 · 令'+g.players[owner].name+'摸'+n+'张牌？',[
          opt('draw','摸牌',{k:'draw',seat:owner,n}),opt('pass','放弃')],{skill:'远谟'})
        break
      }
      case 'farSecret':chooseCard(g,seat,'间计','密选一张手牌',[...p.hand],{k:'farSecretPair',seat});break
      case 'farSecretPair':
        selectMany(g,seat,'间计',contenders(g,seat),2,{k:'farSecretAsk',seat,hidden:card},{min:2,seats:true});break
      case 'farSecretAsk':
        event(g,seat,'间计');pay(g,'间计')
        secret(g,{k:'farSecretChoose',seat,a:selected[0],b:selected[1],hidden:t.hidden});break
      case 'farSecretChoose':secret(g,t);break
      case 'farSecretDone':{
        const {a,b,won,tied,hidden,first,second}=t
        const from=won?a:b,to=won?b:a
        const jobs:Task[]=[]
        if(!tied&&canSlash(g,from,to,[],true))jobs.push({k:'response',name:'杀',seat:from,from:seat,useSlashTo:to,ignoreSlashDistance:true,
          prompt:'间计 · 对拼点未赢者使用杀',success:[{k:'cardFollowSlash',from,to}],failure:[]})
        if(slash(g.cards[hidden].name)){
          if(first===hidden)jobs.push({k:'damage',from:seat,to:a,name:'间计',n:1})
          if(second===hidden)jobs.push({k:'damage',from:seat,to:b,name:'间计',n:1})
        }
        push(g,...jobs);break
      }
      case 'playPhase':delete g.turn.farWounded;return false
      case 'nextTurn':
        if(!t.farKarmaSeen&&g.turn.farKarma){
          t.farKarmaSeen=true
          for(const i of order(g,seat))if(owns(g,i,621,'浮图')){
            karmic(g,i,'damage',false);karmic(g,i,'heal',true)
          }
        }
        return false
      case 'damage':case 'heal':
        if(!t.farEnlightened&&from!=null&&(!t.chain||t.k==='heal')&&owns(g,from,621,'佛宗')){
          t.n=(t.n??1)+1;t.farEnlightened=true
        }
        return false
      case 'farKarmaSpend':
        event(g,seat,'浮图');discard(g,card,'move')
        targetResult(g,t.next.playId,t.next.targetKey,'prevented','浮图防止伤害',seat);break
      case 'farPure':chooseGround(g,t);break
      case 'farPureAim':
        if(t.targets.length===t.hues.length)applyKarma(g,t)
        else chooseSeat(g,seat,'净土',t.hues[t.targets.length]?'增加上限和回复体力':'指定伤害目标',order(g,seat),{...t,k:'farPureChoose'})
        break
      case 'farPureChoose':push(g,{...t,k:'farPureAim',targets:[...t.targets,to]});break
      case 'farPureHeal':
        if(g.players[to].alive){g.players[to].maxHp+=t.n;push(g,{k:'heal',from:seat,to,n:t.n})}
        break
      case 'farPureAwaken':off(g,seat,'浮图');grant(g,seat,'佛宗');break
      case 'farKarmaFight':
        if(p.alive)chooseSeat(g,seat,'劫辨','与一人拼点',grounds(g,seat),{k:'farKarmaContest',seat});break
      case 'farKarmaContest':{
        const ids=[...p.hand,...pile(g,seat,'业')]
        event(g,seat,'劫辨',to)
        const options=ids.map(id=>opt('card:'+id,label(g,id),{k:'fireContestPick',seat,to,picker:to,name:'劫辨',first:id,after:{k:'farKarmaWon',seat,to}}))
        if(options.length)ask(g,seat,'劫辨 · 选择手牌或业拼点',options,{skill:'劫辨'})
        break
      }
      case 'farKarmaWon':
        if(t.won&&p.alive&&g.players[to].alive)ask(g,seat,'劫辨 · 选择胜利效果',[
          opt('hit','造成一点伤害',{k:'damage',from:seat,to,name:'劫辨',n:1}),
          opt('take','令其回复并摸牌，再取其两张',{k:'heal',from:seat,to,n:1},{k:'draw',seat:to,n:1},{k:'farKarmaTake',seat,to})
        ],{skill:'劫辨'})
        break
      case 'farKarmaTake':take(g,seat,to,2,'劫辨',{k:'farKarmaDone'});break
      case 'farKarmaDone':break
      default:return false
    }
    return true
  }
}

