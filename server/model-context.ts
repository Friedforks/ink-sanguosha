import {identityHero} from '../game/catalog'
import {heroInEdition} from '../game/god-zhaoyun-version'
import {kingdomHero} from '../game/kingdoms-catalog'
import {modelSkillRoster} from './model-skills'
import {view,getDecision} from '../game/engine'
import {humanDecision} from '../game/skill-ui'
import {journal,type MemoryRow} from '../game/match-memory'
import {visibleHistory} from '../lib/public-speech'
import type {Game} from '../game/types'
import {kingdomPerspective} from './kingdom-perspective'

export function modelTable(g:Game,seat:number,all:boolean,archive:MemoryRow[]=[]){
  if(g.mode==='kingdoms')all=false
  const memory=journal(g)
  const timeline=visibleHistory([...archive,...memory.rows],seat,all)
  const kingdom=kingdomPerspective(g,seat,timeline)
  const {events,log,reveals,resolution,resolutionStack,...board}=view(g,seat,all)
  const roster=modelSkillRoster(g,board.players,seat,timeline)
  const ownDecision=getDecision(g,seat)
  const decision=ownDecision?.seat===seat ? ownDecision : null
  const current=decision ? humanDecision(g,decision).skillUI : undefined
  const draft=decision&&g.phase==='选将'
    ? decision.options.flatMap(o=>{
        const hero=o.id.startsWith('kgHero:')?kingdomHero(o.id.slice(7),g.edition)
          :o.id.startsWith('hero:')?identityHero(o.id.slice(5),g.edition,o.heroId)
          :(g.mode==='team3v3'||g.mode==='duel1v1')&&o.id.startsWith('pick-general:')&&o.heroId?identityHero(o.label,g.edition,o.heroId):undefined
        return hero?[{...(hero.heroId?{heroId:hero.heroId}:{}),name:hero.name,faction:hero.faction,hp:hero.hp,skills:heroInEdition(hero,board.godZhaoyunEdition).skills}]:[]
      }) : []
  // Human UI buffers are bounded for animation. The model receives the complete
  // chronological journal instead, including public actions between two other seats.
  return {
    history:{start:memory.start,format:'首列 -1 是公开记录，其余数字为座号。event 为牌桌事件，reveal 为实际公开亮牌（原因、席位和结果、牌面），log 为战报，decision 为该席当时的选择及可见资料，hand 为实际获得和离开的手牌，look 为该席私下看过的牌及原因；chat 是房间成员的公开桌聊（序号、昵称、提及和原文）。',timeline},
    ...board, resolving:resolutionStack?.length?resolutionStack:resolution?[resolution]:[],
    perspective:all?'全知纯模型局':'按席位可见',yourSeat:seat,
    ...(kingdom?{kingdomPerspective:kingdom}:{}),
    ...(draft.length?{draft}:{}),
    ...(current && current.mode!=='menu' ? {currentSkill:current} : {}),
    players:board.players.map(({skillState: _legacyLabels, ...p})=>({...p,skills:roster[p.seat]})),
  }
}
