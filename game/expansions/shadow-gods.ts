import type {Game,Task} from '../types'
import {ruleFor,toggleChain} from '../military'
import {ask,discard,emit,log,opt,order, nextSeat,push,red,skill} from '../shared'
import {chooseSeats,chooseZone} from './picks'

// Original announced printing: https://www.feihuo.com/article/detail/article_id/79639.html
// https://www.sanguosha.cn/pc/guide-info-53.html details the positive mark requirement and chained targets.
export function dragonNature(g:Game,seat:number,ids:number[]):'fire'|'thunder'|undefined {
  if(g.active!==seat||!g.turn.dragonMode||ids.length!==1||!g.players[seat].hand.includes(ids[0]))return
  const card=g.cards[ids[0]]
  if(g.turn.dragonMode==='fire' && red(g,ids[0],seat))return 'fire'
  if(g.turn.dragonMode==='thunder' && ['锦囊','延时'].includes(ruleFor(card.name).type))return 'thunder'
}
export function campLimit(g:Game,seat:number){
  return g.players[seat].flags.chained&&order(g,seat).some(i=>skill(g,i,'结营'))?2:0
}
export function armyDamage(g:Game,from:number|null,to:number,n:number) {
  for(const seat of [from,to])if(seat!==null&&skill(g,seat,'军略')){
    g.players[seat].flags.army=(g.players[seat].flags.army||0)+n
    emit(g,{type:'skill',from:seat,label:'军略',amount:n})
  }
}
function stand(g:Game,to:number){return !g.players[to].flags.chained&&!skill(g,to,'谦节')}
function targets(g:Game,seat:number,n:number){
  return order(g,seat).filter(to=>n%2===1 || stand(g,to))
}
export function handleShadowGod(g:Game,t:Task):boolean {
  const seat:number=t.seat,p=g.players[seat]
  switch(t.k) {
    case 'divineDragon': {
      const mode=p.flags.dragonNext==='thunder'?'thunder':'fire'
      p.flags.dragonNext=mode==='fire'?'thunder':'fire'
      emit(g,{type:'skill',from:seat,label:'龙怒'})
      const after:Task={k:'divineDragonReady',seat,mode}
      if(mode==='fire')push(g,{k:'loseHp',to:seat,n:1},after)
      else {
        p.maxHp--;p.hp=Math.min(p.hp,p.maxHp)
        log(g,p.name+' 因龙怒减少1点体力上限。')
        if(p.maxHp<=0){push(g,{k:'forestDeath',to:seat,from:null,direct:true});break}
        push(g,after)
      }
      break
    }
    case 'divineDragonReady':
      if(p.alive){g.turn.dragonMode=t.mode;push(g,{k:'draw',seat,n:1})}break
    case 'divineCamp': {
      const valid=order(g,nextSeat(g,seat)).filter(to=>to!==seat&&stand(g,to))
      if(valid.length)chooseSeats(g,seat,'结营',valid,{k:'divineCampChoose',seat},false)
      break
    }
    case 'divineCampChoose':
      emit(g,{type:'skill',from:seat,to:t.to,label:'结营'});toggleChain(g,t.to);break
    case 'divineArmyWindow': {
      if(!p.alive)break
      const n:number=p.flags.army||0,options=[]
      const chain=order(g,seat).filter(i=>g.players[i].flags.chained)
      if(n&&!t.crush&&targets(g,seat,n).length)
        options.push(opt('crush',n%2?'摧克 · 对一人造成伤害':'摧克 · 横置一人并弃其牌',{...t,k:'divineCrushPick'}))
      if(n>7&&!t.mass)options.push(opt('mass','摧克 · 移去全部军略，伤害所有其他角色',{...t,k:'divineCrushMass'}))
      if(n&&!p.flags.blazeUsed&&chain.length)options.push(opt('blaze','绽火 · 弃装备并造成火焰伤害',{...t,k:'divineBlazePick',max:n,chosen:[]}))
      if(options.length)ask(g,seat,'出牌阶段开始 · 有'+n+'枚军略',[...options,opt('pass','结束选择')],{skill:'军略'})
      break
    }
    case 'divineCrushPick': {
      const n:number=p.flags.army||0
      chooseSeats(g,seat,'摧克',targets(g,seat,n),{...t,k:'divineCrush',odd:!!(n%2)},false);break
    }
    case 'divineCrush': {
      emit(g,{type:'skill',from:seat,to:t.to,label:'摧克'})
      push(g,{...t,k:'divineArmyWindow',crush:true})
      if(t.odd)push(g,{k:'damage',from:seat,to:t.to,n:1,name:'摧克'})
      else {
        toggleChain(g,t.to)
        chooseZone(g,seat,t.to,'摧克',{k:'discard',seat,to:t.to})
      }
      break
    }
    case 'divineCrushMass':
      p.flags.army=0;emit(g,{type:'skill',from:seat,label:'摧克'})
      push(g,...order(g,g.active).filter(i=>i!==seat).map(to=>({k:'damage',from:seat,to,n:1,name:'摧克'})),
        {...t,k:'divineArmyWindow',mass:true,crush:true});break
    case 'divineBlazePick': {
      const chosen:number[]=t.chosen, possible=order(g,seat).filter(i=>g.players[i].flags.chained&&!chosen.includes(i))
      if(chosen.length===t.max || !possible.length){push(g,{...t,k:'divineBlazeVictim'});break}
      const options=possible.map(to=>opt('target:'+to,g.players[to].name,{...t,chosen:[...chosen,to]}))
      if(chosen.length)options.push(opt('done','确定这些角色',{...t,k:'divineBlazeVictim'}))
      ask(g,seat,'绽火 · 选择横置角色',options,{skill:'绽火',selectedSeats:chosen});break
    }
    case 'divineBlazeVictim':
      chooseSeats(g,seat,'绽火',t.chosen,{...t,k:'divineBlazeUse'},false);break
    case 'divineBlazeUse':
      p.flags.army=0;p.flags.blazeUsed=true;emit(g,{type:'skill',from:seat,to:t.to,label:'绽火'})
      push(g,...order(g,g.active).filter(i=>t.chosen.includes(i)).map(to=>({k:'divineBlazeEquip',to})),
        {k:'damage',from:seat,to:t.to,n:1,nature:'fire',name:'绽火'},{...t,k:'divineArmyWindow'});break
    case 'divineBlazeEquip':
      for(const id of [...g.players[t.to].equip])discard(g,id);break
    default:return false
  }
  return true
}
