import type { Game, Option } from '../../../types'
import { ask, discard, draw, emit, label, opt, order, push, skill } from '../../../shared'
import { canSlash } from '../../../cards'
import { ruleFor } from '../../../military'
import { cardsOf, chooseSeat } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { event, selectMany, usable } from './core'

import { avatars } from '../../mountain'
import { setFameFace } from '../../limit-fame-support'

function swapMasks(g:Game,s:number,selected:string[]){
  const f=g.players[s].flags
  const choices:string[]=f.avatars.filter((x:string)=>x!==f.avatarHero&&!selected.includes(x))
  const next=(chosen:string[])=>({k:'westMaskPick',seat:s,chosen})
  const opts=choices.map(name=>opt('mask:'+name,name,next([...selected,name])))
  if(selected.length===2||!choices.length&&selected.length){
    f.avatars=f.avatars.filter((x:string)=>!selected.includes(x))
    avatars(g,s,selected.length,selected)
    event(g,s,'化身')
    return
  }
  if(selected.length)opts.push(opt('done','只更换一张',{...next(selected),done:true}))
  opts.push(opt('pass','保留化身牌'))
  ask(g,s,'化身 · 选择一至两张未亮出的化身换新',opts,{skill:'化身'})
  g.decision!.privateToActor=true
}
function gearChanged(g:Game,s:number,previous:number){
  if(!owns(g,s,285,'勤国')||g.stack.some(t=>t.k==='westGearCheck'&&t.seat===s))return
  push(g,{k:'westGearCheck',seat:s,previous,movementTrigger:true})
}
function confiscate(g:Game,seat:number,to:number){
  const p=g.players[seat],ids=cardsOf(g,to)
  const activate={k:'skillEvent',seat,to,name:'行殇'}
  const opts:Option[]=[]
  if(ids.length)opts.push(opt('take','拿走手牌与装备',activate,{k:'moveHand',to:seat,cards:ids}))
  if(p.hp<p.maxHp)opts.push(opt('heal','回复一点体力',activate,{k:'heal',from:seat,to:seat,n:1}))
  if(opts.length)ask(g,seat,'行殇 · 选择效果',[...opts,opt('pass','放弃')],{skill:'行殇'})
}
function raidSupply(g:Game,seat:number){
  for(const i of others(g,seat))if(owns(g,i,275,'截辎')){event(g,i,'截辎',seat);draw(g,i,1)}
}
export const heirs:FrontierRules={
  freeRange(g,s,to,name){
    return name==='兵粮寸断'&&owns(g,s,275,'断粮')&&g.players[to].hand.length>=g.players[s].hand.length
  },
  limit(g,s){
    const p=g.players[s]
    return p.flags.westHeroism&&skill(g,s,'英姿')||owns(g,s,298,'怀子')||g.active===s&&g.turn.delegated&&owns(g,s,297,'放权')?p.maxHp-p.hp:0
  },
  drawBonus(g,s){return g.players[s].flags.westHeroism&&skill(g,s,'英姿')?1:0},
  death(g,s,killer){
    const list=[s,...(killer==null||killer===s?[]:[killer])]
    for(const i of list)if(owns(g,i,283,'破虏'))push(g,{k:'westBreakEnemy',seat:i})
  },
  equip(g,s){gearChanged(g,s,g.players[s].equip.length-1)},
  loss(g,s,_id,zone){if(zone==='equip')gearChanged(g,s,g.players[s].equip.length+1)},
  use(g,c,steps,after){
    if(c.response||c.from!==g.active||!['武器','防具','+1马','-1马','宝物'].includes(ruleFor(c.name)?.type))return
    if(owns(g,c.from,296,'直谏')&&g.phase==='出牌阶段')steps.push({k:'skillEvent',seat:c.from,name:'直谏'},{k:'draw',seat:c.from,n:1})
    if(owns(g,c.from,285,'勤国'))after.push({k:'westStateStrike',seat:c.from})
  },
  handle(g,t){
    const {seat,to,card,selected}=t,p=g.players[seat]
    switch(t.k){
      case 'drawPhase':
        if(!p.alive||g.turn.westSupplyDue||!others(g,seat).some(i=>owns(g,i,275,'截辎')))return false
        g.turn.westSupplyDue=true
        push(g,{k:'westSupply',seat})
        return false
      case 'westSupply':
        delete g.turn.westSupplyDue
        if(p.alive&&(g.turn.skipDraw||g.phase!=='摸牌阶段'))raidSupply(g,seat)
        break
      case 'playPhase':
        if(owns(g,seat,291,'挑衅'))delete g.turn.taunt
        if(p.faction==='吴'&&others(g,seat).some(i=>owns(g,i,295,'制霸')))delete g.turn.zhiba
        return false
      case 'forestInheritance':
        if(!owns(g,seat,282,'行殇'))return false
        confiscate(g,seat,to);break
      case 'forestFlip':
        if(!owns(g,seat,282,'放逐'))return false
        event(g,seat,'放逐',to)
        ask(g,to,'放逐 · 选择效果',[
          opt('flip','摸'+t.n+'张并翻面',{k:'westExileFlip',seat:to,n:t.n}),
          ...(usable(g,to).length>=t.n?[opt('discard','弃'+t.n+'张并失去一点体力',{k:'packDiscard',name:'放逐',seat:to,n:t.n},{k:'loseHp',from:null,to,n:1,name:'放逐'})]:[])
        ],{skill:'放逐'})
        break
      case 'westExileFlip':
        draw(g,seat,t.n);setFameFace(g,seat,!p.flags.flipped)
        emit(g,{type:'status',to:seat,label:p.flags.flipped?'翻至背面':'翻至正面'});break
      case 'westBreakEnemy':{
        const list=order(g,g.active)
        selectMany(g,seat,'破虏',list,list.length,{k:'westSpoils',seat},{seats:true,prompt:'指定各摸'+((p.flags.westBreak??0)+1)+'张牌的角色'})
        break
      }
      case 'westSpoils':
        p.flags.westBreak=(p.flags.westBreak??0)+1;event(g,seat,'破虏')
        push(g,...selected.map((i:number)=>({k:'draw',seat:i,n:p.flags.westBreak})));break
      case 'westGearCheck':
        if(p.alive&&p.equip.length!==t.previous&&p.equip.length===p.hp&&p.hp<p.maxHp){
          event(g,seat,'勤国');push(g,{k:'heal',from:seat,to:seat,n:1})
        }
        break
      case 'westStateStrike':
        if(p.alive)chooseSeat(g,seat,'勤国','视为使用杀',others(g,seat).filter(i=>canSlash(g,seat,i)),{k:'westStateSlash',seat})
        break
      case 'westStateSlash':
        push(g,{k:'cardCommit',from:seat,costs:[],chosen:[to],name:'杀',conversion:'勤国',freeSlash:true});break
      case 'mountAvatar':{
        if(!owns(g,seat,294,'化身')||!p.flags.avatarSkill||t.westChange)return false
        const unshown=p.flags.avatars.filter((x:string)=>x!==p.flags.avatarHero)
        if(!unshown.length)return false
        ask(g,seat,'化身 · 选择更换方式',[
          opt('change','改用另一化身',{...t,westChange:true}),
          opt('exchange','更换未亮出的化身',{k:'westMaskPick',seat,chosen:[]}),
          opt('pass','不更换')
        ],{skill:'化身'})
        break
      }
      case 'westMaskPick':
        if(t.done){
          p.flags.avatars=p.flags.avatars.filter((x:string)=>!t.chosen.includes(x))
          avatars(g,seat,t.chosen.length,t.chosen);event(g,seat,'化身')
        }else swapMasks(g,seat,t.chosen)
        break
      default:return false
    }
    return true
  },
  status(g,s,_privateView,add){
    const p=g.players[s]
    if(p.flags.westBreak)add({id:'westBreak',label:'破虏',value:p.flags.westBreak,detail:'下次发动破虏时，指定的每人摸'+(p.flags.westBreak+1)+'张牌。'})
  }
}
