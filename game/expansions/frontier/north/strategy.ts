import { ask, discard, draw, effectiveSuit, label, moveToHand, opt, order, push, random, red, remove } from '../../../shared'
import { reveal } from '../../../reveals'
import { chooseCard, chooseSeat, targetsOf } from '../../choices'
import { setFameFace } from '../../limit-fame-support'
import type { Game } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { announce, atPhase, payable, select } from './tools'

const suits=['黑桃','红桃','梅花','方块']
const eligible=(g:Game,seat:number)=>g.players[seat].hand.filter(id=>!g.turn.northUsedSuits?.[seat]?.includes(effectiveSuit(g,seat,id)))
const zhou:FrontierRules={
  drawBonus(g,seat){return g.turn.northYingzi?.[seat]??0},
  limit(g,seat){return g.turn.northYingzi?.[seat]??0},
  options(g,seat,list){
    if(owns(g,seat,500,'反间')&&!g.turn.northFanjianStop?.[seat]&&eligible(g,seat).length&&targetsOf(g,seat).length)
      list.push(opt('skill:反间','反间 · 猜花色',{k:'northFanjian',seat}))
  },
  handle(g,t){
    const {seat,to,card}=t,p=g.players[seat]
    switch(t.k){
      case 'drawPhase':{
        if(g.turn.skipDraw||!owns(g,seat,500,'英姿'))return false
        const n=Number(p.hand.length>=2)+Number(p.hp>=2)+Number(p.equip.length>0)
        if(g.turn.northYingzi?.[seat]===undefined){
          (g.turn.northYingzi??={})[seat]=n
          if(n)announce(g,seat,'英姿',seat,n)
        }
        return false
      }
      case 'northFanjian':
        chooseSeat(g,seat,'反间','选择猜花色的人',targetsOf(g,seat),{k:'northFanjianCost',seat})
        return true
      case 'northFanjianCost':
        chooseCard(g,seat,'反间','选择要扣置的手牌',eligible(g,seat),{k:'northClaim',seat,to})
        return true
      case 'northClaim':
        ask(g,seat,'反间 · 声明花色',[
          ...suits.map(claim=>opt('suit:'+claim,'声称是'+claim,{k:'northGuess',seat,to,card,claim})),
          opt('cancel','取消反间')],{skill:'反间',selectedCards:[card]})
        g.decision!.privateToActor=true
        return true
      case 'northGuess':{
        if(!owns(g,seat,500,'反间')||!eligible(g,seat).includes(card)||!g.players[to].alive)return true
        const actual=effectiveSuit(g,seat,card)
        const bySeat=g.turn.northUsedSuits??={}
        ;(bySeat[seat]??=[]).push(actual)
        announce(g,seat,'反间',to)
        remove(g,card);g.table.push(card)
        const next={k:'northFanjianReveal',seat,to,card,truth:t.claim===actual}
        ask(g,to,'反间 · '+p.name+' 声称是'+t.claim+'，你认为？',[
          opt('true','相符',{...next,guess:true}),opt('false','不符',{...next,guess:false}),
          opt('flip','翻面并使本回合反间失效',next)],{skill:'反间'})
        return true
      }
      case 'northFanjianReveal':{
        const stop=t.guess===undefined||t.guess===t.truth
        if(t.guess===undefined)setFameFace(g,to,!g.players[to].flags.flipped)
        if(stop)(g.turn.northFanjianStop??={})[seat]=true
        reveal(g,'show','反间',[card],{seat,note:t.guess===undefined?'翻面':stop?'猜中':'猜错'})
        moveToHand(g,to,card)
        if(!stop)push(g,{k:'loseHp',from:null,to,n:1})
        return true
      }
    }
    return false
  }
}

const zhen:FrontierRules={
  handle(g,t){
    const {seat,card,to}=t
    switch(t.k){
      case 'turnPreparation':
        return owns(g,seat,501,'洛神')&&atPhase(g,t,{k:'northLuoshen',seat})
      case 'northLuoshen':
        chooseSeat(g,seat,'洛神','从哪一席开始亮牌？',order(g,seat),{k:'northParade',seat})
        return true
      case 'northParade':{
        const alive=order(g,to)
        announce(g,seat,'洛神',to)
        push(g,...alive.filter(i=>i!==seat).slice(0,Math.ceil(alive.length/2)).map(to=>({k:'northShowOne',seat,to})))
        return true
      }
      case 'northShowOne':
        if(g.players[seat].alive&&g.players[to].alive)chooseCard(g,to,'洛神','亮出一张手牌',g.players[to].hand,{k:'northTakeBlack',seat,to},false)
        return true
      case 'northTakeBlack':
        if(g.players[to].hand.includes(card)){
          reveal(g,'show','洛神',[card],{seat:to})
          if(red(g,card,to))discard(g,card)
          else{
            (g.turn.luoshenCards??=[]).push(card)
            moveToHand(g,seat,card)
          }
        }
        return true
    }
    return false
  },
  loss(g,seat,id,zone){
    if(zone==='hand'&&g.turn.luoshenCards?.includes(id)&&owns(g,seat,501,'洛神'))
      g.turn.luoshenCards=g.turn.luoshenCards.filter((card:number)=>card!==id)
  }
}

const pei:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,504,'爵制')&&payable(g,seat).length>=2)list.push(opt('skill:爵制','爵制 · 按点数取牌',{k:'northJuezhi',seat}))
  },
  freeUse(g,seat,_name,ids){
    const last=g.players[seat]?.flags.northRank
    return !!last&&ids.length===1&&g.cards[ids[0]].rank%last===0&&owns(g,seat,504,'行图')
  },
  freeSlash(g,seat,ids){return ids.length===1&&g.turn.northFreeRank?.[seat]===ids[0]},
  use(g,c,before){
    if(c.respondOnly||!owns(g,c.from,504,'行图'))return
    const p=g.players[c.from],old=p.flags.northRank
    const rank=c.ids.length===1?g.cards[c.ids[0]].rank:undefined
    const free=!!old&&!!rank&&rank%old===0
    ;(g.turn.northFreeRank??={})[c.from]=free?c.ids[0]:undefined
    p.flags.northRank=rank
    if(rank&&old&&old%rank===0)before.push({k:'skillEvent',seat:c.from,name:'行图'},{k:'draw',seat:c.from,n:1})
    else if(free&&['杀','酒'].includes(c.name))announce(g,c.from,'行图')
  },
  status(g,seat,_private,add){
    const rank=g.players[seat]?.flags.northRank
    if(rank&&owns(g,seat,504,'行图'))add({id:'north-rank',label:'行图',value:rank,detail:'上一张用牌的点数。约数可摸牌，倍数不限次数。'})
  },
  handle(g,t){
    if(t.k==='northJuezhi'){
      const ids=payable(g,t.seat)
      select(g,t.seat,'爵制',ids,2,ids.length,{k:'northCollectRank',seat:t.seat})
      return true
    }
    if(t.k!=='northCollectRank')return false
    const {seat}=t,ids:number[]=t.picked
    const rank=ids.reduce((n,id)=>n+g.cards[id].rank,0)%13||13
    announce(g,seat,'爵制',seat,rank)
    for(const id of ids)discard(g,id)
    const pool=g.pile.filter(id=>g.cards[id].rank===rank)
    if(pool.length)moveToHand(g,seat,pool[Math.floor(random(g)*pool.length)])
    return true
  }
}

export const strategy=[zhou,zhen,pei]
