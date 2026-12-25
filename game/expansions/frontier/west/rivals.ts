import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, moveToHand, opt, order, push, red, skill } from '../../../shared'
import { reveal } from '../../../reveals'
import { cardsOf, chooseCard, chooseSeat } from '../../choices'
import { others } from '../../picks'
import { contestRank } from '../../mobile-debate'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, pay, selectMany, spent, usable } from './core'

const rivals=(g:Game,seat:number)=>others(g,seat).filter(i=>!skill(g,i,'谦节')&&g.players[i].hand.length)
const injured=(g:Game,s:number)=>order(g,s).filter(i=>g.players[i].hp<g.players[i].maxHp)
const equipped=(g:Game,s:number)=>order(g,s).filter(i=>g.players[i].equip.length)
function noteMoves(g:Game,s:number,n:number,direction:string){
  if(!owns(g,s,205,'弘德')||g.phase==='发牌阶段'||g.phase==='选将')return
  const last=g.stack.at(-1)
  if(last?.k==='westKindness'&&last.seat===s&&last.direction===direction)last.n+=n
  else push(g,{k:'westKindness',seat:s,direction,n,movementTrigger:true})
}
export const rivalsRules:FrontierRules={
  options(g,seat,opts){
    const p=g.players[seat],x=p.maxHp-p.hp
    if(owns(g,seat,201,'鼓舌')&&p.hand.length&&(g.turn.westDebates??0)<1+(g.turn.westBonusDebates??0)&&rivals(g,seat).length)
      action(opts,seat,'鼓舌','同时与至多三名角色拼点','westTongue')
    if(owns(g,seat,202,'去疾')&&x>0&&!spent(g,'去疾')&&usable(g,seat).length>=x)
      action(opts,seat,'去疾','弃 '+x+' 张，回复至多 '+x+' 人','westRemedy',{x})
    if(owns(g,seat,205,'定叛')&&equipped(g,seat).length&&
       (g.turn.westPacifications??0)<g.players.filter(q=>q.alive&&q.role==='反贼').length)
      action(opts,seat,'定叛','令一名有装备的角色摸牌并选择后果','westPacification')
    if(owns(g,seat,208,'连诛')&&!spent(g,'连诛')&&cardsOf(g,seat).length)
      action(opts,seat,'连诛','展示并交出一张牌','westPunish')
  },
  limit(g,s){return owns(g,s,208,'黠慧')?g.players[s].hand.filter(id=>!red(g,id,s)).length:0},
  exempt(g,s,id){return owns(g,s,208,'黠慧')&&!red(g,id,s)},
  handLocked(g,s,id){return !!g.players[s].flags.westWit?.includes(id)},
  loss(g,seat,id,zone){
    const f=g.players[seat].flags
    if(f.westWit?.includes(id))f.westWit=f.westWit.filter((i:number)=>i!==id)
    if(zone==='judge')return
    noteMoves(g,seat,1,'loss')
    if(owns(g,seat,208,'黠慧')&&!red(g,id,seat))(g.turn.westOrigin??={})[id]=seat
  },
  inDiscard(g,_seat,id){if(g.turn.westOrigin)delete g.turn.westOrigin[id]},
  gain(g,seat,ids){
    noteMoves(g,seat,ids.length,'gain')
    if(!g.turn.westOrigin)return
    for(const id of ids){
      const owner=g.turn.westOrigin[id]
      delete g.turn.westOrigin[id]
      if(owner!=null&&owner!==seat){
        ;(g.players[seat].flags.westWit??=[]).push(id)
        event(g,owner,'黠慧',seat)
      }
    }
  },
  hpLost(g,t){delete g.players[t.to].flags.westWit},
  handle(g,t){
    const {seat,to,card,selected,owner}=t,p=g.players[seat]
    switch(t.k){
      case 'playPhase':
        delete g.turn.westDebates;delete g.turn.westPacifications
        return false
      case 'westTongue':
        chooseCard(g,seat,'鼓舌','选择一张手牌同时拼点',p.hand,{k:'westTongueTargets',seat})
        break
      case 'westTongueTargets':
        selectMany(g,seat,'鼓舌',rivals(g,seat),3,{k:'westTongueStart',seat,card},{seats:true})
        break
      case 'westTongueStart':
        g.turn.westDebates=(g.turn.westDebates??0)+1;event(g,seat,'鼓舌')
        push(g,{k:'westTonguePick',seat,card,remaining:order(g,seat).filter(i=>selected.includes(i)),picked:[]})
        break
      case 'westTonguePick':{
        const [who,...remaining]=t.remaining
        if(who!=null){
          ask(g,who,'鼓舌 · 私选拼点牌，选定后统一公开',g.players[who].hand.map(id=>
            opt('card:'+id,label(g,id),{...t,remaining,picked:[...t.picked,{who,id}]})),{skill:'鼓舌'})
          g.decision!.privateToActor=true
          break
        }
        const rank=contestRank(g,seat,card),n=p.flags.westTongue??0
        const ids=[card,...t.picked.map((row:{id:number})=>row.id)]
        reveal(g,'show','鼓舌 · 拼点',ids,{seat,captions:[p.name,...t.picked.map((row:{who:number})=>g.players[row.who].name)]})
        const next={k:'westTongueResolve',seat,card,picked:t.picked,rank}
        if(rank<=n)ask(g,seat,'激词 · '+(rank===n?'本回合多发动一次鼓舌':'拼点牌点数增加 '+n),[
          opt('invoke','发动激词',{k:'westWords',seat,n,next}),opt('pass','放弃',next)
        ],{skill:'激词',revealed:ids})
        else push(g,next)
        break
      }
      case 'westWords':
        event(g,seat,'激词')
        if(t.next.rank===t.n)g.turn.westBonusDebates=(g.turn.westBonusDebates??0)+1
        else t.next.rank+=t.n
        push(g,t.next)
        break
      case 'westTongueResolve':{
        const steps:Task[]=[]
        for(const {who,id} of t.picked){
          const rank=contestRank(g,who,id)
          if(t.rank<=rank)steps.push({k:'westTongueLoss',seat,owner:seat})
          if(t.rank>=rank)steps.push({k:'westTongueLoss',seat:who,owner:seat})
        }
        push(g,...steps)
        discard(g,card,'move')
        for(const {id} of t.picked)discard(g,id,'move')
        break
      }
      case 'westTongueLoss':
        if(!p.alive||!g.players[owner].alive)break
        if(seat===owner){
          p.flags.westTongue=(p.flags.westTongue??0)+1
          if(p.flags.westTongue>=7){push(g,{k:'forestDeath',to:seat,from:null,direct:true});break}
        }
        ask(g,seat,'鼓舌 · 弃一张牌，或让'+g.players[owner].name+'摸一张',[
          ...usable(g,seat).map(id=>opt('card:'+id,label(g,id),{k:'discard',card:id})),
          opt('draw','令其摸一张',{k:'draw',seat:owner,n:1})
        ],{skill:'鼓舌'})
        break
      case 'endPhase':{
        if(t.westTroops||!p.alive||p.hand.length>=2)return false
        const list=order(g,seat).filter(i=>owns(g,i,202,'郡兵'))
        return list.length>0&&before(g,t,'westTroops',...list.map(owner=>({k:'westTroops',seat,owner})))
      }
      case 'westTroops':
        if(p.hand.length<2&&g.players[owner].alive)ask(g,seat,'郡兵 · 摸一张并与'+g.players[owner].name+'交换等量手牌？',[
          opt('invoke','发动郡兵',{k:'skillEvent',seat:owner,to:seat,name:'郡兵'},{k:'draw',seat,n:1},{k:'westTroopsGive',seat,owner}),
          opt('pass','放弃')
        ],{skill:'郡兵'})
        break
      case 'westTroopsGive':
        if(seat!==owner){
          push(g,{k:'westTroopsReturn',seat:owner,to:seat,n:p.hand.length})
          for(const id of [...p.hand])moveToHand(g,owner,id)
        }
        break
      case 'westTroopsReturn':
        selectMany(g,seat,'郡兵',cardsOf(g,seat),t.n,{k:'westTroopsDone',seat,to},{min:t.n,mandatory:true})
        break
      case 'westTroopsDone':
        for(const id of selected)moveToHand(g,to,id)
        break
      case 'westRemedy':
        selectMany(g,seat,'去疾',usable(g,seat),t.x,{k:'westRemedyWho',seat,x:t.x},{min:t.x})
        break
      case 'westRemedyWho':
        selectMany(g,seat,'去疾',injured(g,seat),t.x,{k:'westRemedyPay',seat,costs:selected},{seats:true})
        break
      case 'westRemedyPay':
        event(g,seat,'去疾');pay(g,'去疾')
        push(g,...order(g,seat).filter(i=>selected.includes(i)).map(to=>({k:'heal',from:seat,to,n:1})),
          ...(t.costs.some((id:number)=>!red(g,id,seat))?[{k:'loseHp',to:seat,name:'去疾',n:1}]:[]))
        for(const id of t.costs)discard(g,id)
        break
      case 'westKindness':
        if(t.n>=2&&p.alive)chooseSeat(g,seat,'弘德','令其他人摸一张',others(g,seat),{k:'westKindnessGive',seat})
        break
      case 'westKindnessGive':
        event(g,seat,'弘德',to);draw(g,to,1)
        break
      case 'westPacification':
        chooseSeat(g,seat,'定叛','选择一名有装备的角色',equipped(g,seat),{k:'westPacificationDraw',seat})
        break
      case 'westPacificationDraw':
        event(g,seat,'定叛',to)
        g.turn.westPacifications=(g.turn.westPacifications??0)+1
        push(g,{k:'draw',seat:to,n:1},{k:'westPacificationOption',seat:to,owner:seat})
        break
      case 'westPacificationOption':
        if(p.alive&&p.equip.length)ask(g,seat,'定叛 · 选择如何处理装备',[
          opt('discard','令其弃置一件装备',{k:'westPacificationDiscard',seat:owner,to:seat}),
          opt('recover','收回全部装备并受一点伤害',{k:'westPacificationRecover',seat,owner})
        ],{skill:'定叛'})
        break
      case 'westPacificationDiscard':
        chooseCard(g,seat,'定叛','选择弃置的装备',g.players[to].equip,{k:'discard'},false)
        break
      case 'westPacificationRecover':
        push(g,{k:'damage',from:owner,to:seat,name:'定叛',n:1})
        for(const id of [...p.equip])moveToHand(g,seat,id)
        break
      case 'westPunish':
        chooseCard(g,seat,'连诛','选择展示并交出的牌',cardsOf(g,seat),{k:'westPunishTarget',seat})
        break
      case 'westPunishTarget':
        chooseSeat(g,seat,'连诛','选择收牌者',others(g,seat),{k:'westPunishShow',seat,card})
        break
      case 'westPunishShow':
        pay(g,'连诛');event(g,seat,'连诛',to);reveal(g,'show','连诛',[card],{seat})
        if(!red(g,card,seat))push(g,{k:'westPunishPay',seat:to,to:seat})
        moveToHand(g,to,card)
        break
      case 'westPunishPay':
        ask(g,seat,'连诛 · 令对方摸两张或自己弃两张',[
          opt('draw','令其摸两张',{k:'draw',seat:to,n:2}),
          ...(usable(g,seat).length>=2?[opt('discard','弃两张',{k:'packDiscard',name:'连诛',seat,n:2})]:[])
        ],{skill:'连诛'})
        break
      default:return false
    }
    return true
  },
  status(g,seat,privateView,add){
    const f=g.players[seat].flags
    if(f.westTongue)add({id:'westTongue',label:'饶舌',value:f.westTongue,detail:'七枚时阵亡。',tone:'negative'})
    if(f.westWit?.length)add({id:'westWit',label:'黠慧',value:f.westWit.length,tone:'negative',
      detail:'体力减少前不可使用、打出或弃置这些牌。'+(privateView?f.westWit.map((id:number)=>label(g,id)).join('、'):'')})
  }
}
