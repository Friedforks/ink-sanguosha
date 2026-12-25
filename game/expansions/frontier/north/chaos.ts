import { ask,discard,label,moveToHand,opt,order,push,red } from '../../../shared'
import { rememberLook } from '../../../match-memory'
import { ruleFor } from '../../../military'
import { offer } from '../../choices'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { announce,select } from './tools'
import { kindOf,randomOne } from './envoys'

function assets(g:Game,to:number,all:boolean){
  const q=g.players[to]
  return all?[...q.hand,...q.equip,...q.judge]:[...q.hand]
}

const chaos:FrontierRules={
  hpLost(g,t,n){
    if(t.chaosOwner!=null&&n>0&&owns(g,t.chaosOwner,597,'乱武'))
      push(g,{k:'northChaosUpgrade',seat:t.chaosOwner})
  },
  use(g,c){
    if(c.respondOnly)return
    for(const i of new Set(c.targets))if(i!==c.from&&owns(g,i,597,'帷幕')){
      const f=g.players[i].flags
      f.northVeilHits=(f.northVeilRound===g.round?f.northVeilHits:0)+1
      f.northVeilRound=g.round
    }
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat],q=g.players[to]
    switch(t.k){
      case 'startTurn':{
        if(t.extra||g.round===0||seat!==(g.competition?order(g,g.competition.first)[0]:g.players.findIndex(v=>v.role==='主公')))return false
        const actors=order(g,seat).filter(i=>{
          const f=g.players[i].flags
          return f.northVeil&&f.northRewarded!==g.round&&owns(g,i,597,'帷幕')&&
            (f.northVeilRound!==g.round||f.northVeilHits<=1)
        })
        if(!actors.length)return false
        for(const i of actors)g.players[i].flags.northRewarded=g.round
        push(g,...actors.map(seat=>({k:'northVeil',seat})),t)
        return true
      }
      case 'northVeil':{
        const id=randomOne(g,g.discard.filter(id=>kindOf(g,id)==='锦囊'&&!red(g,id)||ruleFor(g.cards[id].name).type==='防具'))
        if(id!=null&&p.alive){announce(g,seat,'帷幕');moveToHand(g,seat,id)}
        return true
      }
      case 'northChaosUpgrade':{
        if(!owns(g,seat,597,'乱武'))return true
        const list=[]
        if(!p.flags.northKill&&owns(g,seat,597,'完杀'))list.push(opt('kill','升级完杀',{k:'northImprove',seat,key:'northKill',name:'完杀'}))
        if(!p.flags.northVeil&&owns(g,seat,597,'帷幕'))list.push(opt('veil','升级帷幕',{k:'northImprove',seat,key:'northVeil',name:'帷幕'}))
        if(list.length)ask(g,seat,'乱武 · 选择要升级的技能',[...list,opt('pass','放弃升级')],{skill:'乱武'})
        return true
      }
      case 'northImprove':
        p.flags[t.key]=true
        announce(g,seat,'升级'+t.name)
        return true
      case 'dying':{
        if(!q.alive||q.hp>0||t.northWansha)return false
        const actors=order(g,g.active).filter(i=>owns(g,i,597,'完杀')&&g.players[i].flags.northKillRound!==g.round&&
          assets(g,to,!!g.players[i].flags.northKill).length)
        if(!actors.length)return false
        push(g,...actors.map(seat=>({k:'northKillOffer',seat,to})),{...t,northWansha:true})
        return true
      }
      case 'northKillOffer':
        if(owns(g,seat,597,'完杀')&&q.alive&&q.hp<=0&&p.flags.northKillRound!==g.round&&assets(g,to,!!p.flags.northKill).length)
          offer(g,seat,'完杀',[{k:'northKillPick',seat,to}])
        return true
      case 'northKillPick':{
        p.flags.northKillRound=g.round
        const all=!!p.flags.northKill
        rememberLook(g,seat,q.hand,'完杀 · '+q.name)
        select(g,seat,'完杀',assets(g,to,all),0,2,{k:'northKillChoice',seat,to,all},'选出',false)
        return true
      }
      case 'northKillChoice':{
        const ids=assets(g,to,t.all),picked:number[]=t.picked.filter((id:number)=>ids.includes(id))
        const rest=ids.filter(id=>!picked.includes(id))
        if(!q.alive)return true
        ask(g,to,'完杀 · 已选择 '+(picked.map(id=>label(g,id)).join('、')||'零张牌'),[
          opt('assign','由'+p.name+'分配所选的 '+picked.length+' 张牌',{k:'northKillAssign',seat,to,cards:picked}),
          opt('discard','弃置其他 '+rest.length+' 张牌',{k:'northKillDrop',seat,to,cards:rest})],
          {skill:'完杀',selectedCards:picked})
        g.decision!.privateToActor=true
        return true
      }
      case 'northKillDrop':
        for(const id of t.cards)if(assets(g,to,true).includes(id)){
          delete q.flags.delayedAs?.[id]
          discard(g,id)
        }
        return true
      case 'northKillAssign':{
        const [id,...rest]=t.cards
        if(id==null||!p.alive||!q.alive)return true
        if(rest.length)push(g,{...t,cards:rest})
        if(!assets(g,to,true).includes(id))return true
        const list=order(g,seat).filter(i=>i!==to).map(dest=>opt('target:'+dest,
          '交给'+g.players[dest].name,{k:'northKillMove',seat,to,card:id,dest}))
        if(!list.length)return true
        ask(g,seat,'完杀 · 分配'+label(g,id),list,{skill:'完杀',selectedCards:[id]})
        g.decision!.privateToActor=true
        return true
      }
      case 'northKillMove':
        if(t.dest!==to&&g.players[t.dest].alive&&assets(g,to,true).includes(card)){
          delete q.flags.delayedAs?.[card]
          moveToHand(g,t.dest,card)
        }
        return true
    }
    return false
  },
  status(g,seat,_private,add){
    const f=g.players[seat].flags
    if(f.northKill)add({id:'north-kill',label:'完杀Ⅱ',tone:'positive',detail:'濒死选牌范围含装备和判定区。'})
    if(f.northVeil)add({id:'north-veil',label:'帷幕Ⅱ',tone:'positive',detail:'上轮成为他人用牌目标至多一次，轮首从弃牌堆取得一张防具或黑色锦囊。'})
  }
}
export { chaos }
