import type { Game, Task } from '../../../types'
import { ask, discard, draw, label, log, opt, order, push, reduceMaxHp, skill } from '../../../shared'
import { distance } from '../../../cards'
import { reveal } from '../../../reveals'
import { offer } from '../../choices'
import { others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, grant, pay, pile, revoke, slash, spent, storeCards, usable } from '../west/core'

import { markRound, oncePerRound } from '../west/core'
import { fromTop, take, batchGain } from './common'

import { slashQuotaReached } from '../../../cards'
import { isProtected } from '../north/siege'

const palace=(g:Game,s:number)=>pile(g,s,'筑殿')
const materialCount=(g:Game,s:number)=>owns(g,s,691,'筑殿')?g.players.filter((_,i)=>owns(g,i,691,'罗材')).length:0
const thresholds=[1,5,9,13]
const legal=(g:Game,to:number,ids:number[])=>palace(g,to).every(i=>ids.every(id=>g.cards[id].rank<g.cards[i].rank))
function unlock(g:Game,s:number,to:number){
  const f=g.players[to].flags,count=palace(g,to).length
  if(count&&!skill(g,to,'罗材',true)){
    grant(g,to,'罗材')
    ;(f.frSources??={}).罗材='mobile:identity:691'
    f.farGranted=true
  }else if(!count&&f.farGranted){
    revoke(g,to,'罗材');delete f.farGranted
  }
  if(count>=13){
    const side=g.players[s].role
    g.winner=g.competition?side+'胜利':side==='主公'||side==='忠臣'?'主公与忠臣':side
    log(g,g.players[s].name+' 完成十三张筑殿。'+g.winner+'获胜。')
  }
}
function build(g:Game,s:number,selected:number[],origin?:number){
  const ids=origin==null?usable(g,s).filter(id=>!isProtected(g,id)&&g.cards[id].rank>0):palace(g,origin)
  const opts=ids.filter(id=>!selected.includes(id)&&selected.every(i=>g.cards[i].rank!==g.cards[id].rank)).map(id=>
    opt('card:'+id,label(g,id),{k:'farPalaceBuild',seat:s,origin,selected:[...selected,id]}))
  if(selected.length){
    opts.push(opt('recast','重铸所选牌',{k:'farPalaceBuildDo',seat:s,origin,selected}))
    for(const to of order(g,s))if(to!==origin&&legal(g,to,selected))opts.push(opt('target:'+to,'放至'+g.players[to].name+'的武将牌上',{k:'farPalaceBuildDo',seat:s,origin,selected,to}))
  }else if(origin==null){
    for(const who of order(g,s))if(palace(g,who).length)opts.push(opt('pile:'+who,'选择'+g.players[who].name+'的筑殿牌',{k:'farPalaceBuild',seat:s,origin:who,selected:[]}))
  }
  ask(g,s,'筑殿 · 选择不同点数的牌及去向',[...opts,opt('pass','取消')],{skill:'筑殿',selectedCards:selected})
}
function construct(g:Game,t:Task){
  const {seat,origin,to}=t,ids:number[]=t.selected
  if(!ids.length||spent(g,'筑殿')||!ids.every(id=>(origin==null?usable(g,seat):palace(g,origin)).includes(id)))return
  if(to!=null&&!legal(g,to,ids))return
  pay(g,'筑殿');event(g,seat,'筑殿',to)
  if(to==null){
    for(const id of ids)discard(g,id,'move')
    if(origin!=null)unlock(g,seat,origin)
    draw(g,seat,ids.length);return
  }
  storeCards(g,to,'筑殿',ids)
  reveal(g,'show','筑殿',ids,{seat:to})
  if(origin!=null)unlock(g,seat,origin)
  unlock(g,seat,to)
  if(!g.winner)draw(g,seat,thresholds.filter(n=>palace(g,to).length>=n).length)
}
function gather(g:Game,s:number){
  const items=order(g,s).flatMap(i=>palace(g,i)).map(id=>g.cards[id])
  const ids=fromTop(g,palace(g,s).length>=5?5:3)
  if(!ids.length)return
  reveal(g,'show','罗材',ids,{seat:s})
  const match=ids.filter(id=>items.some(c=>c.rank===g.cards[id].rank||[...c.name].some(ch=>/\p{Script=Han}/u.test(ch)&&g.cards[id].name.includes(ch))))
  batchGain(g,s,match)
  for(const id of ids)if(!match.includes(id))discard(g,id,'move')
}
function lost(g:Game,s:number){return g.players[s].maxHp-g.players[s].hp}
export const palaceRules:FrontierRules={
  options(g,s,opts){
    if(owns(g,s,691,'筑殿')&&!spent(g,'筑殿')&&(usable(g,s).length||order(g,s).some(i=>palace(g,i).length)))
      action(opts,s,'筑殿','选取不同点数的牌、移动筑殿或重铸','farPalaceBuild',{selected:[]})
    if(owns(g,s,691,'罗材')&&!spent(g,'罗材'))action(opts,s,'罗材','取与筑殿点数或文字相合的牌','farGather')
    if(owns(g,s,692,'决仇')&&!g.players[s].flags.farVengeance)
      action(opts,s,'决仇','令距离一以内的各人体力上限降低至体力','farVengeance')
  },
  limit:materialCount,drawBonus:materialCount,
  freeUse(g,s,name){return slash(name)&&owns(g,s,692,'陇骁')&&others(g,s).some(i=>lost(g,i)<lost(g,s))},
  prohibit(g,s,to,name,costs){
    return slash(name)&&s===g.active&&g.phase==='出牌阶段'&&owns(g,s,692,'陇骁')&&lost(g,to)>=lost(g,s)&&slashQuotaReached(g,s,costs)
  },
  status(g,s,_,add){
    if(g.turn.farDenyHeal?.includes(s))add({id:'farDenyHeal',label:'隐锋',detail:'本回合不能回复体力。'})
    const ids=palace(g,s)
    if(ids.length)add({id:'farPalaceCards',label:'筑殿牌',detail:ids.map(id=>label(g,id)).join('、')})
  },
  defend(g,t){
    const s=[t.from,t.to].find(i=>i!=null&&owns(g,i,692,'隐锋')&&!t.farFengChecked?.includes(i))
    if(s==null)return false
    const hit={...t,farFengChecked:[...(t.farFengChecked??[]),s]}
    const ids=(t.physicals??(t.card!=null?[t.card]:[])).filter((id:number)=>g.table.includes(id))
    const opts=[opt('ban','双方本回合不能回复体力',{k:'farFengBan',seat:s,hit})]
    if(ids.length)opts.push(opt('take','受伤者获得伤害牌，结算后减一点体力上限',{k:'farFengTake',seat:s,hit,ids}))
    ask(g,s,'隐锋 · 选择伤害附加效果',opts,{skill:'隐锋'})
    return true
  },
  handle(g,t){
    const {seat,to,hit}=t,p=g.players[seat]
    switch(t.k){
      case 'farPalaceBuild':build(g,seat,t.selected,t.origin);break
      case 'farPalaceBuildDo':construct(g,t);break
      case 'farGather':
        if(!t.outside){pay(g,'罗材');event(g,seat,'罗材')}
        gather(g,seat);break
      case 'farFengBan':
        event(g,seat,'隐锋',hit.to)
        g.turn.farDenyHeal=[...new Set([...(g.turn.farDenyHeal??[]),hit.from,hit.to].filter(i=>i!=null))]
        push(g,hit);break
      case 'farFengTake':
        event(g,seat,'隐锋',hit.to)
        batchGain(g,hit.to,t.ids)
        push(g,{...hit,farFengMax:true});break
      case 'heal':
        if(!g.turn.farDenyHeal?.includes(to))return false
        event(g,to,'隐锋');break
      case 'farVitalsChange':
        if(owns(g,seat,692,'陇骁')){event(g,seat,'陇骁',to);draw(g,seat,1)}
        break
      case 'farVengeance':
        p.flags.farVengeance=true;event(g,seat,'决仇')
        for(const i of order(g,seat))if(distance(g,seat,i)<=1)reduceMaxHp(g,i,lost(g,i))
        break
      case 'afterDamage':
        if(t.farFengMax){delete t.farFengMax;reduceMaxHp(g,to)}
        if(owns(g,to,691,'罗材')&&!oncePerRound(g,to,'罗材')){
          markRound(g,to,'罗材')
          if(palace(g,to).length>=9)return before(g,t,'farPalaceHit',{k:'farGatherOffer',seat:to})
        }
        return false
      case 'farGatherOffer':offer(g,seat,'罗材',[{k:'farGather',seat,outside:true}]);break
      default:return false
    }
    return true
  }
}

