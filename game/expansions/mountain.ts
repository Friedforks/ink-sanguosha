import { addToEquip, reduceMaxHp } from '../shared'
import {rememberLook} from '../match-memory'
import {setFameFace} from './limit-fame-support'
import {bindKingdomDeclaration,hiddenKingdomSlot} from '../kingdoms'
import {reveal} from '../reveals'
import {moveToHand,effectiveSuit,skillSourceId} from '../shared'
import { cardMeta, heroesForRuleset } from '../catalog'
import { canSlash, inAttackRange } from '../cards'
import {disabled} from './thunder'
import { targetResult } from '../resolution'
import { ask, discard, draw, emit, label, log, opt, order, push, random, remove, shuffled, skill } from '../shared'
import type { Game, Option, Task } from '../types'
import { cardsOf, chooseCard, chooseSeat, discardChosen, giveCard, offer, targetsOf } from './choices'

const phaseNames:Record<string,string>={judgmentPhase:'判定',drawPhase:'摸牌',playPhase:'出牌',discardPhase:'弃牌'}
const mark=(g:Game,seat:number,name:string,to?:number)=>emit(g,{type:'skill',from:seat,to,label:name})
const awaken=(g:Game,seat:number,name:string,...gained:string[])=>{
  const p=g.players[seat];p.flags[name]=true
  mark(g,seat,name)
  if((name==='凿险'||name==='魂姿')&&!reduceMaxHp(g,seat))return false
  p.flags.gainedSkills=[...new Set([...(p.flags.gainedSkills||[]),...gained])]
  return true
}
const delayedName=(g:Game,seat:number,id:number)=>g.players[seat].flags.delayedAs?.[id]??g.cards[id].name
export function movable(g:Game,owner:number,id:number) {
  const isJudge=g.players[owner].judge.includes(id)
  const name=delayedName(g,owner,id)
  return targetsOf(g,owner).filter(i=>isJudge?
    !g.players[i].flags.noJudge&&!skill(g,i,'谦节')&&!g.players[i].judge.some(v=>delayedName(g,i,v)===name)&&!(name==='乐不思蜀'&&skill(g,i,'谦逊')):
    !disabled(g,i,cardMeta[g.cards[id].name].type)&&!g.players[i].equip.some(v=>cardMeta[g.cards[v].name].type===cardMeta[g.cards[id].name].type))
}
const avatarsForbidden=['忠傲','志继','凿险','若愚','魂姿','制霸','护驾','激将','救援','血裔','颂威','暴虐','立军','乱武','涅槃','焚城','化身','新生']
export function avatars(g:Game,seat:number,n:number,exclude:string[]=[]){
  const p=g.players[seat],existing:string[]=p.flags.avatars??=[]
  p.flags.avatars=existing
  const drawn=shuffled(g,heroesForRuleset(g.ruleset,g.edition,g.poolRevision??1).filter(h=>!exclude.includes(h.name)&&!g.players.some(p=>p.hero===h.name||p.flags.avatars?.includes(h.name))&&h.skills.some(s=>!avatarsForbidden.includes(s.name)&&!/(?:觉醒技|限定技|主公技)/.test(s.description))))
  const names=drawn.slice(0,n).map(h=>h.name)
  existing.push(...names);rememberLook(g,seat,names,'取得化身')
}
export function mountainOptions(g:Game,seat:number):Option[]{
  const p=g.players[seat],others=targetsOf(g,seat),opts:Option[]=[]
  if(skill(g,seat,'挑衅')&&!g.turn.taunt&&others.some(i=>skillSourceId(g,seat,'挑衅')==='mobile:identity:291'||inAttackRange(g,i,seat)))opts.push(opt('skill:挑衅','挑衅',{k:'mountTaunt',seat}))
  if(skill(g,seat,'直谏')&&p.hand.some(id=>cardMeta[g.cards[id].name].type.match(/武器|防具|马|宝物/)&&movable(g,seat,id).length))opts.push(opt('skill:直谏','直谏',{k:'mountInstall',seat}))
  if(p.faction==='吴'&&p.hand.length&&!g.turn.zhiba&&others.some(i=>skill(g,i,'制霸')&&!skill(g,i,'谦节')&&g.players[i].hand.length))opts.push(opt('skill:制霸','制霸 · 与主公拼点',{k:'mountContest',seat}))
  return opts
}
export function mountainPhase(g:Game,t:Task):boolean {
  const s=t.seat,p=g.players[s]
  if(!p?.alive||t.mountainChecked||!phaseNames[t.k]||t.k==='playPhase'&&g.turn.skipPlay||t.k==='drawPhase'&&g.turn.skipDraw)return false
  const resume={...t,mountainChecked:true},opts:Option[]=[]
  const shifting=skill(g,s,'巧变')||!!hiddenKingdomSlot(g,s,'巧变')
  if(shifting&&p.hand.length)opts.push(...p.hand.map(card=>opt('qiaobian:'+card,'巧变 · 弃 '+label(g,card),{k:'mountShift',seat:s,phase:t.k,card})))
  if(t.k==='playPhase'&&skill(g,s,'放权'))opts.push(opt('fangquan','发动放权',{k:'mountDelegate',seat:s}))
  if(!opts.length)return false
  ask(g,s,'进入'+phaseNames[t.k]+'阶段前，是否跳过？',[...opts,opt('pass','正常进入',resume)],{skill:shifting?'巧变':'放权'})
  if(p.hand.length)bindKingdomDeclaration(g,s,'巧变',o=>o.id.startsWith('qiaobian:'))
  return true
}
export function mountainPrepare(g:Game,seat:number){
  const p=g.players[seat]
  if(skill(g,seat,'化身'))push(g,{k:'mountAvatar',seat})
  if(skill(g,seat,'凿险')&&skillSourceId(g,seat,'凿险')!=='mobile:identity:643'&&!p.flags.凿险&&(p.flags.huishiReady==='凿险'||p.flags.fields?.length>=3)){
    if(!awaken(g,seat,'凿险','急袭'))return
  }
  if(skill(g,seat,'魂姿')&&!p.flags.魂姿&&(p.flags.huishiReady==='魂姿'||p.hp===1||skillSourceId(g,seat,'魂姿')==='mobile:identity:295'&&p.hp<=2)){
    if(!awaken(g,seat,'魂姿','英姿','英魂'))return
    if(skillSourceId(g,seat,'魂姿')==='mobile:identity:295'){p.flags.westHeroism=true;(p.flags.frSources??={}).英姿='mobile:identity:295'}
  }
  if(skill(g,seat,'若愚')&&!p.flags.若愚&&(p.flags.huishiReady==='若愚'||order(g,seat).every(i=>g.players[i].hp>=p.hp))){awaken(g,seat,'若愚','激将');p.maxHp++;push(g,{k:'heal',from:seat,to:seat,n:1})}
  if(skill(g,seat,'志继')&&!p.flags.志继&&(p.flags.huishiReady==='志继'||!p.hand.length)){if(skillSourceId(g,seat,'志继')==='mobile:identity:291'){p.flags.westStarGaze=true;(p.flags.frSources??={}).观星='mobile:identity:291'}awaken(g,seat,'志继','观星');push(g,{k:'mountLegacy',seat})}
}
export function mountainInjured(g:Game,t:Task) {
  if(!g.players[t.to]?.alive)return
  if(skill(g,t.to,'新生'))push(g,...Array.from({length:t.n},()=>({k:'mountRebirth',seat:t.to})))
  if(t.name==='杀')for(const seat of order(g,g.active).reverse())if(skill(g,seat,'悲歌')&&cardsOf(g,seat).length)push(g,{k:'mountElegy',seat,from:t.from,to:t.to,n:t.n})
}
export function mountainDeath(g:Game,to:number,from:number|null) {
  if(!g.players[to].kingdom&&from!=null&&skill(g,to,'断肠')){
    const p=g.players[from]
    mark(g,to,'断肠',from);p.flags.silenced=true;p.flags.gainedSkills=[];delete p.flags.avatarSkill
    const original=heroesForRuleset(g.ruleset,g.edition,g.poolRevision??1).find(h=>h.name===p.hero)
    if(original){p.faction=original.faction;p.gender=original.gender}
    delete p.flags.avatars
  }
}
export function mountainEnd(g:Game,seat:number){
  if(skill(g,seat,'化身'))push(g,{k:'mountAvatar',seat})
  if(g.turn.delegated&&g.players[seat].hand.length)push(g,{k:'mountDelegatePay',seat})
}
export function handleMountain(g:Game,t:Task):boolean{
  const {seat,to,card}=t,p=g.players[seat]
  switch(t.k){
    case 'packDiscard':discardChosen(g,t);break
    case 'packDiscardOne':discard(g,card);push(g,{...t,k:'packDiscard',n:t.n-1});break
    case 'mountShift':
      mark(g,seat,'巧变');discard(g,card)
      if(t.phase==='drawPhase')push(g,{k:'mountSeize',seat,taken:[]})
      if(t.phase==='playPhase')push(g,{k:'mountMove',seat})
      break
    case 'mountSeize':
      if(t.taken.length<2)chooseSeat(g,seat,'巧变','选择一人获得一张手牌',targetsOf(g,seat).filter(i=>!t.taken.includes(i)&&g.players[i].hand.length>0),{...t,k:'mountTake'})
      break
    case 'mountTake':{
      const hand=g.players[to].hand
      if(hand.length)giveCard(g,hand[Math.floor(random(g)*hand.length)],seat)
      push(g,{...t,k:'mountSeize',taken:[...t.taken,to]});break
    }
    case 'mountMove':{
      const opts=order(g,seat).flatMap(owner=>[...g.players[owner].equip,...g.players[owner].judge].filter(id=>movable(g,owner,id).length).map(id=>opt('move:'+id,g.players[owner].name+' · '+delayedName(g,owner,id),{...t,k:'mountMoveTo',owner,card:id})))
      if(opts.length)ask(g,seat,'巧变 · 选择要移动的场上牌',[...opts,opt('pass','放弃')],{skill:'巧变'});break
    }
    case 'mountMoveTo':chooseSeat(g,seat,'巧变','移入哪名角色的相应区域',movable(g,t.owner,card),{...t,k:'mountMoveCommit'});break
    case 'mountMoveCommit':{
      const owner=g.players[t.owner],dest=g.players[to],judge=owner.judge.includes(card),name=delayedName(g,t.owner,card)
      const caster=owner.flags.indulgenceBy?.[card]
      remove(g,card)
      if(judge){dest.judge.push(card);(dest.flags.delayedAs??={})[card]=name;if(caster!==undefined)(dest.flags.indulgenceBy??={})[card]=caster;delete owner.flags.delayedAs?.[card]}
      else addToEquip(g,to,card)
      break
    }
    case 'mountFarm':offer(g,seat,'屯田',[{k:'judge',seat,then:{k:'mountField',seat}}]);break
    case 'mountField':
      if(p.hero==='界邓艾'&&g.table.includes(card)&&effectiveSuit(g,seat,card)==='红桃')moveToHand(g,seat,card)
      else if(effectiveSuit(g,seat,card)!=='红桃'&&g.table.includes(card)){remove(g,card);(p.flags.fields??=[]).push(card);log(g,p.name+' 将 '+label(g,card)+' 置为田。')}break
    case 'mountLegacy':
      ask(g,seat,'志继 · 选择觉醒效果',[opt('draw','摸两张牌',{k:'draw',seat,n:2},{k:'mountReduce',seat}),...(p.hp<p.maxHp?[opt('heal','回复1点体力',{k:'heal',from:seat,to:seat,n:1},{k:'mountReduce',seat})]:[])],{skill:'志继'});break
    case 'mountReduce':reduceMaxHp(g,seat);break
    case 'mountTaunt':{
      const any=skillSourceId(g,seat,'挑衅')==='mobile:identity:291'
      chooseSeat(g,seat,'挑衅',any?'选择一名其他角色':'选择攻击范围包含你的角色',targetsOf(g,seat).filter(i=>any||inAttackRange(g,i,seat)),{...t,k:'mountTaunted'});break
    }
    case 'mountTaunted':{
      mark(g,seat,'挑衅',to);g.turn.taunt=true
      const failure=[{k:'cardChooseFrom',from:seat,to,name:'挑衅',allowJudge:false}]
      if(canSlash(g,to,seat))push(g,{k:'response',seat:to,name:'杀',useSlashTo:seat,success:[{k:'cardFollowSlash',from:to,to:seat}],failure})
      else push(g,...failure);break
    }
    case 'mountJoy':{
      const ids=cardsOf(g,t.from).filter(id=>cardMeta[g.cards[id].name].type==='基本')
      const fail={k:'mountNoSlash',playId:t.playId,targetKey:t.targetKey}
      if(!ids.length){push(g,fail);break}
      ask(g,t.from,'享乐 · 弃一张基本牌以继续此杀',[...ids.map(id=>opt('card:'+id,label(g,id),{k:'discard',card:id},t.resume)),opt('pass','令此杀无效',fail)],{skill:'享乐'});break
    }
    case 'mountNoSlash':targetResult(g,t.playId,t.targetKey,'prevented','享乐令杀无效');break
    case 'mountDelegate':mark(g,seat,'放权');g.turn.delegated=true;break
    case 'mountDelegatePay':chooseCard(g,seat,'放权','弃一张手牌以安排额外回合',p.hand,{...t,k:'mountDelegateTo'});break
    case 'mountDelegateTo':chooseSeat(g,seat,'放权','立即进行额外回合',targetsOf(g,seat),{...t,k:'mountExtra'});break
    case 'mountExtra':discard(g,card);g.turn.extraTo=to;break
    case 'mountInstall':chooseCard(g,seat,'直谏','选择装备手牌',p.hand.filter(id=>/武器|防具|马|宝物/.test(cardMeta[g.cards[id].name].type)&&movable(g,seat,id).length),{...t,k:'mountInstallTo'});break
    case 'mountInstallTo':chooseSeat(g,seat,'直谏','选择有相应空栏的角色',movable(g,seat,card),{...t,k:'mountGiveEquip'});break
    case 'mountGiveEquip':remove(g,card);addToEquip(g,to,card);mark(g,seat,'直谏',to);draw(g,seat,1);break
    case 'mountPolitics':{
      // 同一张实体牌可在一次弃牌阶段被拾回后再次弃置。弃牌次数和可拿回的实体牌数不同。
      const ids=[...new Set<number>(t.cards)].filter(id=>g.discard.includes(id))
      chooseCard(g,seat,'固政','选择退还给弃牌者的手牌',ids,{...t,k:'mountPoliticsTake',cards:[...new Set<number>(g.turn.allPhaseDiscards??ids)]});break
    }
    case 'mountPoliticsTake':{
      giveCard(g,card,to);mark(g,seat,'固政',to)
      const rest=[...new Set<number>(t.cards)].filter(id=>g.discard.includes(id))
      if(rest.length)ask(g,seat,'固政 · 是否取得其余弃牌？',[opt('take','获得剩余牌',{k:'moveHand',to:seat,cards:rest}),opt('pass','留在弃牌堆')],{skill:'固政'});break
    }
    case 'mountPassion':offer(g,seat,'激昂',[{k:'draw',seat,n:1}]);break
    case 'mountContest':{
      const lord=targetsOf(g,seat).find(i=>skill(g,i,'制霸')&&!skill(g,i,'谦节')&&g.players[i].hand.length)
      if(lord===undefined)break
      g.turn.zhiba=true
      const duel={k:'fireContestPick',name:'制霸',seat,picker:seat,to:lord,after:{k:'mountWin',seat:lord}}
      if(g.players[lord].flags.魂姿)ask(g,lord,'制霸 · 是否接受拼点？',[opt('accept','接受',duel),opt('pass','拒绝')],{skill:'制霸'})
      else push(g,duel);break
    }
    case 'mountWin':if(!t.won)offer(g,seat,'制霸',[{k:'moveHand',to:seat,cards:[t.first,t.second].filter(id=>g.discard.includes(id))}]);break
    case 'mountElegy':chooseCard(g,seat,'悲歌','弃一张牌令受伤角色判定',cardsOf(g,seat),{...t,k:'mountElegyJudge'});break
    case 'mountElegyJudge':discard(g,card);mark(g,seat,'悲歌',to);push(g,{k:'judge',seat:to,then:{k:'mountElegyResult',seat,to,from:t.from,n:t.n,upgraded:skillSourceId(g,seat,'悲歌')==='mobile:identity:292'}});break
    case 'mountElegyResult':{
      const suit=effectiveSuit(g,to,card)
      if(suit==='红桃')push(g,{k:'heal',from:seat,to,n:t.upgraded?t.n??1:1})
      else if(suit==='方块')draw(g,to,t.upgraded?3:2)
      else if(t.from!=null&&g.players[t.from].alive){
        if(suit==='梅花')push(g,{k:'packDiscard',seat:t.from,n:2,name:'悲歌'})
        else{const src=g.players[t.from];setFameFace(g,t.from,!src.flags.flipped);emit(g,{type:'status',to:t.from,label:src.flags.flipped?'翻至背面':'翻至正面'})}
      }break
    }
    case 'mountAvatar':{
      const opts=(p.flags.avatars??[] as string[]).flatMap((hero:string)=>{
        const h=heroesForRuleset(g.ruleset,g.edition,g.poolRevision??1).find(h=>h.name===hero)
        return (h?.skills??[]).filter(s=>!avatarsForbidden.includes(s.name)&&!/(?:觉醒技|限定技|主公技)/.test(s.description)).map(s=>opt('avatar:'+hero+':'+s.name,hero+' · '+s.name,{k:'mountBecome',seat,hero,name:s.name}))
      })
      if(opts.length)ask(g,seat,'化身 · 选择武将及其一项技能',p.flags.avatarSkill?[...opts,opt('pass','保留化身')]:opts,{skill:'化身'});break
    }
    case 'mountBecome':{
      const h=heroesForRuleset(g.ruleset,g.edition,g.poolRevision??1).find(h=>h.name===t.hero)!
      p.flags.avatarSkill=t.name;p.flags.avatarHero=h.name;p.flags.avatarHeroId=h.heroId;p.faction=h.faction;p.gender=h.gender
      reveal(g,'show','化身',[],{seat,hero:h.name,note:'获得技能「'+t.name+'」'})
      emit(g,{type:'skill',from:seat,label:'化身 · '+h.name+' · '+t.name});break
    }
    case 'mountFirstAvatar':avatars(g,seat,skillSourceId(g,seat,'化身')==='mobile:identity:294'?3:2);push(g,{k:'mountAvatar',seat});break
    case 'mountRebirth':
      if(skillSourceId(g,seat,'新生')==='mobile:identity:294'){mark(g,seat,'新生');avatars(g,seat,1)}
      else offer(g,seat,'新生',[{k:'mountGainAvatar',seat}])
      break
    case 'mountGainAvatar':avatars(g,seat,1);break
    default:return false
  }
  return true
}
