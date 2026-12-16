import {act,applyCardBatch,arrangeStargaze,createGame,type Game} from '../game/engine'
import {recordRuleWords} from '../game/rule-random'
import type {Room} from './room'

export type Actor='human'|'model'|'timeout'|'trustee'|'bot'|'automatic'
export type RuleAction=
  |{op:'start';edition?:Game['edition'];names:string[];ruleset:Game['ruleset'];draft:'free'|'random';mode:NonNullable<Game['mode']>;counter:number;pool?:Game['seasonPool']}
  |{op:'act';seat:number;id:string;choice:string}
  |{op:'batch';seat:number;id:string;cards:unknown}
  |{op:'layout';seat:number;id:string;layout:unknown}
  |{op:'intent';seat:number;id:string;hero:string}
export type RuleSlot={id:string;seq:number;digest:string}
export type RuleStep={actor:Actor;action:RuleAction;words:number[]}
type Observe=(step:RuleStep,g:Game)=>void
const observers=new WeakMap<Room,Observe>()

export function observeRules(room:Room,observe:Observe){observers.set(room,observe)}
export function applyRule(game:Game|null,action:RuleAction):Game|null{
  if(action.op==='start')return createGame(action.names,undefined,action.ruleset,action.draft,action.mode,action.counter,action.pool,action.edition)
  if(!game)throw Error('牌局尚未开始')
  switch(action.op){
    case 'act':return act(game,action.seat,action.id,action.choice)
    case 'batch':return applyCardBatch(game,action.seat,action.id,action.cards)
    case 'layout':return arrangeStargaze(game,action.seat,action.id,action.layout)?game:null
    case 'intent':{
      const c=game.competition
      if(game.mode!=='team2v2'||!c||c.pending[action.seat]?.id!==action.id||!c.picks[action.seat]?.includes(action.hero))return null
      ;(c.intents??={})[action.seat]=action.hero
      return game
    }
  }
}
export function ruleTransition(room:Room,action:RuleAction,actor:Actor){
  const observe=observers.get(room)
  if(!observe)return applyRule(room.game,action)
  const {result,words}=recordRuleWords(()=>applyRule(room.game,action))
  if(result)observe({action,actor,words},result)
  return result
}

