import identityURL from './practice-assets/identity.onnx?url'
import military8URL from './practice-assets/military8.onnx?url'
import kingdomsURL from './practice-assets/kingdoms.onnx?url'
import duel1v1URL from './practice-assets/duel1v1.onnx?url'
import team2v2URL from './practice-assets/team2v2.onnx?url'
import team3v3URL from './practice-assets/team3v3.onnx?url'
import {encodePracticeV3} from '../../game/practice/observation-v3'
import {createPracticeChannel,practiceFrame} from '../../game/practice/inference-channel'
import {oncePerDecision,rankPracticeMenu} from '../../game/practice/menu-policy'
import {guardPracticeResponse} from '../../game/practice/response-guard'
import {guardOptionalMenu,type OptionalMenuState} from '../../game/practice/optional-menu'
import type {Game} from '../../game/engine'

const modeURLs:Record<string,string>={
  identity:identityURL,
  standard:identityURL,
  military8:military8URL,
  kingdoms:kingdomsURL,
  duel1v1:duel1v1URL,
  team2v2:team2v2URL,
  team3v3:team3v3URL,
}

const channel=createPracticeChannel(
  ()=>new Worker(new URL('./practice-worker.ts',import.meta.url),{type:'module'}),
  async (url,frame,signal)=>(await import('./practice-runtime')).runPracticeBlock(url,frame,signal),
)

type CancelGuard=OptionalMenuState & {sig:string;lastPlay:string|null;blocked:Set<string>;counts:Record<string,number>}
const cancelGuards=new WeakMap<Game,Map<number,CancelGuard>>()

export const neuralChoice=oncePerDecision(async (g,signal)=>{
  const d=g.decision
  if(!d?.options.length)throw new Error('No pending practice menu')
  const rawMode=g.mode??'identity'
  const key=modeURLs[rawMode]?rawMode:'identity'
  const url=modeURLs[key]
  const check=()=>{
    if(signal?.aborted||g.decision!==d)throw new Error('Practice menu changed')
  }
  check()
  const sp=g.players[d.seat]
  const stateSig=`${g.turns}|${d.seat}|${sp.hp}|${sp.hand.join(',')}|${sp.equip.join(',')}|${sp.kingdom?.headShown?1:0}|${sp.kingdom?.deputyShown?1:0}`
  let gameGuards=cancelGuards.get(g)
  if(!gameGuards){
    channel.recoverWorker()
    gameGuards=new Map()
    cancelGuards.set(g,gameGuards)
  }
  let guard=gameGuards.get(d.seat)
  if(!guard||guard.sig!==stateSig){
    guard={sig:stateSig,lastPlay:null,blocked:new Set(),counts:{}}
    gameGuards.set(d.seat,guard)
  }
  const hasEnd=d.options.some(o=>o.id==='end')
  const ranked=await rankPracticeMenu(g,menu=>{
    check()
    return channel.score(url,practiceFrame(encodePracticeV3(menu)),signal)
  },hasEnd?guard.blocked:undefined)
  check()
  const response=guardPracticeResponse(g,ranked.choice,ranked.logits)
  const choice=guardOptionalMenu(g,guard,response,ranked.logits)
  if(hasEnd){
    if(choice!=='end'){
      const c=(guard.counts[choice]??0)+1
      guard.counts[choice]=c
      guard.lastPlay=choice
      if(c>=2)guard.blocked.add(choice)
    }else{
      guard.lastPlay=null
    }
  }else if((choice==='cancel'||choice==='pass'||choice==='done')&&guard.lastPlay){
    guard.blocked.add(guard.lastPlay)
    guard.lastPlay=null
  }
  return choice
})
