import type { Game } from '../../../types'
import { discard, draw, effectiveSuit, label, moveToHand, opt, push, red, takeTop } from '../../../shared'
import { playable, targets } from '../../../cards'
import { reveal } from '../../../reveals'
import { chooseCard, offer } from '../../choices'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, selectMany, usable } from './core'
import { asCard } from './edict'

const available=(g:Game,s:number)=>usable(g,s,true).filter(id=>!g.turn.westArrowSuits?.includes(effectiveSuit(g,s,id)))
export const arsenal:FrontierRules={
  options(g,s,opts){
    const p=g.players[s]
    if(owns(g,s,268,'涅槃')&&!p.flags.nirvanaUsed)action(opts,s,'涅槃','重整牌区、体力和武将牌','militaryNirvana')
    if(owns(g,s,269,'双雄')&&typeof g.turn.westChallengeRed==='boolean'){
      for(const id of usable(g,s,true))if(red(g,id,s)!==g.turn.westChallengeRed&&playable(g,s,'决斗',[id]))
        opts.push(opt('shuangxiong:'+id,'双雄 · '+label(g,id)+'作决斗',asCard(s,id,'决斗','双雄')))
    }
    if(owns(g,s,270,'乱击')&&available(g,s).length>=2&&playable(g,s,'万箭齐发',[]))
      action(opts,s,'乱击','取两张本回合未用过的花色作为万箭齐发','westArchery')
  },
  targetBonus(g,s,name){return name==='铁索连环'&&owns(g,s,268,'连环')?1:0},
  use(g,c,before,after){
    if(c.respondOnly&&c.respondPlayId!=null){
      const response=g.turn.westArrows?.[c.respondPlayId]
      if(c.name==='闪'&&response&&response.from!==c.from)
        before.push({k:'draw',seat:c.from,n:1})
      const duel=g.turn.westChallenges?.[c.respondPlayId]
      if(c.name==='杀'&&duel&&duel.from!==c.from)duel.ids.push(...c.ids)
    }
    if(c.respondOnly||c.playId==null)return
    if(c.name==='万箭齐发'&&owns(g,c.from,270,'乱击')){
      if(c.conversion==='乱击')(g.turn.westArrowSuits??=[]).push(...c.ids.map(id=>effectiveSuit(g,c.from,id)))
      ;(g.turn.westArrows??={})[c.playId]={from:c.from,n:c.targets.length}
      after.push({k:'westArrowsFinish',seat:c.from,playId:c.playId})
    }
    if(c.conversion==='双雄'&&owns(g,c.from,269,'双雄')){
      ;(g.turn.westChallenges??={})[c.playId]={from:c.from,ids:[]}
      after.push({k:'westChallengeFinish',playId:c.playId})
    }
  },
  event(g,e){
    if(e.type==='damage'&&e.playId!=null&&g.turn.westArrows?.[e.playId])g.turn.westArrows[e.playId].hit=true
  },
  handle(g,t){
    const {seat,card,to,playId,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'drawPhase':
        if(!owns(g,seat,269,'双雄')||t.westDouble||g.turn.skipDraw)return false
        offer(g,seat,'双雄',[{k:'westDoubleShow',seat}],[{...t,westDouble:true}]);break
      case 'westDoubleShow':{
        g.phase='摸牌阶段'
        const ids:number[]=[]
        for(let i=0;i<2;i++){
          const id=takeTop(g)
          if(id!=null){ids.push(id);g.table.push(id)}
        }
        if(!ids.length)break
        reveal(g,'show','双雄',ids,{seat})
        chooseCard(g,seat,'双雄','获得其中一张，本回合另一色可作决斗',ids,{k:'westDoubleTake',seat,ids},false)
        break
      }
      case 'westDoubleTake':
        g.turn.westChallengeRed=red(g,card,seat)
        for(const id of t.ids)if(id===card)moveToHand(g,seat,id);else discard(g,id,'move')
        break
      case 'afterDamage':{
        const duel=g.turn.westChallenges?.[playId]
        if(!duel||t.westChallenge||duel.from!==to||!g.players[to].alive)return false
        const ids=duel.ids.filter((id:number)=>g.table.includes(id)||g.discard.includes(id))
        if(!ids.length)return false
        const next={...t,westChallenge:true}
        offer(g,to,'双雄',[{k:'westDoubleClaim',seat:to,ids},next],[next])
        break
      }
      case 'westDoubleClaim':
        for(const id of t.ids)if(g.table.includes(id)||g.discard.includes(id))moveToHand(g,seat,id)
        break
      case 'westChallengeFinish':
        delete g.turn.westChallenges[playId];break
      case 'westArchery':
        selectMany(g,seat,'乱击',available(g,seat),2,{k:'westArcheryUse',seat},{min:2})
        break
      case 'westArcheryUse':
        push(g,asCard(seat,selected,'万箭齐发','乱击'));break
      case 'westArrowsFinish':{
        const current=g.turn.westArrows?.[playId]
        if(current&&!current.hit&&p.alive)draw(g,seat,current.n)
        if(current)delete g.turn.westArrows[playId]
        break
      }
      default:return false
    }
    return true
  },
  status(g,s,_private,add){
    if(s!==g.active)return
    if(g.turn.westArrowSuits?.length)add({id:'westArrowSuits',label:'乱击',value:[...new Set(g.turn.westArrowSuits)].join('、'),detail:'本回合已用于乱击的花色。'})
    if(typeof g.turn.westChallengeRed==='boolean')add({id:'westChallengeRed',label:'双雄',value:g.turn.westChallengeRed?'黑':'红',detail:'本回合相应颜色的手牌可当决斗。'})
  }
}
