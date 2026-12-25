import type { Game, Option, Task } from '../../../types'
import { ask, discard, draw, effectiveSuit, label, moveToHand, opt, order, push, skill, takeTop } from '../../../shared'
import { playable } from '../../../cards'
import { reveal } from '../../../reveals'
import { currentPlay, targetResult } from '../../../resolution'
import { chooseSeat, offer } from '../../choices'
import { chooseZone, others } from '../../picks'
import { owns } from '../helpers'
import type { FrontierRules } from '../contract'
import { action, before, event, grant, pile, selectMany, storeCards } from './core'

const donors=(g:Game,s:number)=>others(g,s).filter(i=>!g.turn.westGiven?.includes(i))
function oneBluff(g:Game,s:number,options:Option[]){
  if(!g.turn.westBluff?.[s])return
  for(let i=options.length-1;i>=0;i--)if(options[i].next[0]?.k==='windBluffCard')options.splice(i,1)
}
function clearStrike(g:Game,seat:number,to:number,t:Task){
  if(!owns(g,seat,136,'贞烈')||seat===to||t.westVehement||!g.players[to]?.alive)return false
  const next:Task={...t,westVehement:true}
  const pass={...next}
  if(t.k==='cardPrepareOne')next.strike={...t.strike,westShield:true}
  else next.westShield=true
  offer(g,seat,'贞烈',[{k:'loseHp',to:seat,n:1,name:'贞烈'},{k:'westRaze',seat,to},next],[pass])
  return true
}
export const regents:FrontierRules={
  options(g,seat,opts){
    oneBluff(g,seat,opts)
    if(g.players[seat].hand.length&&donors(g,seat).length&&owns(g,seat,152,'仁德'))
      action(opts,seat,'仁德','交给未收到过仁德牌的角色','westMercy')
  },
  response(g,req,opts){oneBluff(g,req.seat,opts)},
  handle(g,t){
    const {k,seat,card,to,selected}=t,p=g.players[seat]
    switch(k){
      case 'cardPrepareOne':return clearStrike(g,t.strike.to,t.strike.from,t)
      case 'cardSlashDefend':
        if(!t.westShield)return false
        targetResult(g,t.playId,t.targetKey,'prevented','贞烈令杀无效',to)
        break
      case 'cardCounter':{
        if(t.westShield){targetResult(g,t.playId,t.targetKey,'prevented','贞烈令锦囊无效',to);break}
        const s=currentPlay(g,t.playId)?.source
        return s!=null&&!!t.yes?.some((r:{k:string})=>r.k==='cardEffect')&&clearStrike(g,to,s,t)
      }
      case 'westRaze':
        if(p.alive&&g.players[to].alive)chooseZone(g,seat,to,'贞烈',{k:'discard'})
        break
      case 'endPhase':
        return owns(g,seat,136,'秘计')&&p.hp<p.maxHp&&before(g,t,'westSecretAsked',{k:'westSecret',seat})
      case 'westSecret':
        ask(g,seat,'秘计 · 选择摸牌数量',[
          ...Array.from({length:p.maxHp-p.hp},(_,i)=>opt('draw:'+(i+1),'摸 '+(i+1)+' 张',{k:'westSecretDraw',seat,n:i+1})),
          opt('pass','放弃')
        ],{skill:'秘计'})
        break
      case 'westSecretDraw':
        event(g,seat,'秘计')
        draw(g,seat,t.n)
        if(p.hand.length>=t.n)selectMany(g,seat,'秘计',p.hand,t.n,{k:'westSecretWho',seat},{min:t.n,prompt:'可分配等量手牌'})
        break
      case 'westSecretWho':
        if(selected.length)chooseSeat(g,seat,'秘计','把'+label(g,selected[0])+'交给谁？',others(g,seat),{k:'westSecretGive',seat,selected},false)
        break
      case 'westSecretGive':
        push(g,{k:'westSecretWho',seat,selected:selected.slice(1)})
        if(p.hand.includes(selected[0]))moveToHand(g,to,selected[0])
        break
      case 'dying':{
        if(t.westScar||!owns(g,to,147,'不屈')||g.players[to].hp>0)return false
        t.westScar=true
        const id=takeTop(g)
        if(id==null)return false
        event(g,to,'不屈')
        const duplicate=pile(g,to,'创').some(other=>g.cards[other].rank===g.cards[id].rank)
        reveal(g,'show','不屈 · 创',[id],{seat:to,note:duplicate?'点数重复，进入弃牌堆':'不重复，回复至一点体力'})
        if(duplicate){discard(g,id,'move');return false}
        storeCards(g,to,'创',[id])
        // A blocked recovery (隐锋) must still finish the original dying window.
        push(g,{k:'heal',from:to,to,n:1-g.players[to].hp},t)
        break
      }
      case 'nextTurn':{
        if(t.westRouse||p.hand.length||!p.alive)return false
        const list=order(g,seat).filter(i=>owns(g,i,147,'奋激')).map(i=>({k:'westRouse',seat:i,to:seat}))
        return !!list.length&&before(g,t,'westRouse',...list)
      }
      case 'westRouse':
        if(!g.players[to].hand.length)offer(g,seat,'奋激',[{k:'draw',seat:to,n:2},{k:'loseHp',to:seat,n:1,name:'奋激'}])
        break
      case 'windQuestion':{
        if(!owns(g,seat,148,'蛊惑')){
          if(g.players[t.askers[0]]?.flags.westGrudge){push(g,{...t,askers:t.askers.slice(1)});break}
          return false
        }
        ;(g.turn.westBluff??={})[seat]=true
        const who=t.askers.find((i:number)=>g.players[i].alive&&g.players[i].hp>0&&!g.players[i].flags.westGrudge)
        if(who==null){push(g,{...t,k:'windBluffResult',accepted:true});break}
        ask(g,who,p.name+' 声明'+t.name+'，是否质疑？',[
          opt('pass','不质疑',{...t,askers:t.askers.slice(t.askers.indexOf(who)+1)}),
          opt('challenge','质疑',{...t,k:'westChallenge',who})
        ],{skill:'蛊惑'})
        break
      }
      case 'westChallenge':{
        const truth=g.cards[t.id].name===t.name
        reveal(g,'show','蛊惑',[t.id],{seat,note:truth?'与声明相同，质疑者获得缠怨':'与声明不符，作废'})
        if(truth){
          grant(g,t.who,'缠怨');g.players[t.who].flags.westGrudge=true
          event(g,seat,'缠怨',t.who)
        }
        push(g,{...t,k:'windBluffResult',accepted:truth})
        break
      }
      case 'windLightning':
        if(!owns(g,seat,149,'雷击'))return false
        chooseSeat(g,seat,'雷击','令另一人判定',others(g,seat),{k:'westLightning',seat})
        break
      case 'westLightning':
        event(g,seat,'雷击',to)
        push(g,{k:'judge',seat:to,then:{k:'westLightningRead',seat,to,judgeName:'雷击'}})
        break
      case 'westLightningRead':{
        const suit=effectiveSuit(g,to,card)
        if(suit==='梅花'||suit==='黑桃')
          push(g,...(suit==='梅花'?[{k:'heal',from:seat,to:seat,n:1}]:[]),
            {k:'damage',from:seat,to,n:suit==='梅花'?1:2,nature:'thunder',name:'雷击'})
        break
      }
      case 'playPhase':
        delete g.turn.westGiven;delete g.turn.westGivenCount
        return false
      case 'westMercy':
        selectMany(g,seat,'仁德',p.hand,p.hand.length,{k:'westMercyTarget',seat})
        break
      case 'westMercyTarget':
        chooseSeat(g,seat,'仁德','选择收牌者',donors(g,seat),{k:'westMercyGive',seat,selected})
        break
      case 'westMercyGive':{
        event(g,seat,'仁德',to)
        ;(g.turn.westGiven??=[]).push(to)
        const prev=g.turn.westGivenCount??0
        g.turn.westGivenCount=prev+selected.length
        if(prev<2&&g.turn.westGivenCount>=2)push(g,{k:'westMercyBasic',seat})
        for(const i of selected)moveToHand(g,to,i)
        break
      }
      case 'westMercyBasic':{
        const options=['杀','火杀','雷杀','桃','酒'].filter(name=>g.cards.some(c=>c.name===name)&&playable(g,seat,name,[]))
        if(options.length)ask(g,seat,'仁德 · 可使用一张基本牌',[
          ...options.map(name=>opt('name:'+name,name,{k:'cardSelect',from:seat,name,costs:[],chosen:[],conversion:'仁德'})),
          opt('pass','放弃')
        ],{skill:'仁德'})
        break
      }
      default:return false
    }
    return true
  },
  status(g,seat,_private,add){
    if(g.players[seat].flags.westGrudge)add({id:'westGrudge',label:'缠怨',detail:'不能质疑蛊惑，体力为一时其他技能失效。',tone:'negative'})
  }
}
