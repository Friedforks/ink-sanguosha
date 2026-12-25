import {cardMeta} from '../catalog'
import {canSlash} from '../cards'
import {rememberLook} from '../match-memory'
import {currentPlay,targetResult} from '../resolution'
import {reveal} from '../reveals'
import {addToHand,ask,discard,draw,effectiveSuit,emit,label,moveToHand,opt,order,push,red,remove,skill,takeTop} from '../shared'
import type {Game,Option,Task} from '../types'
import {phaseDrawCount} from './mountain-gods'
import {jileiLocked} from './mobile-council'
import {chooseCards,chooseSeats,chooseZone,others} from './picks'

export {readyBreakthrough} from './mobile-breakthrough.ready'
const has=(g:Game,seat:number,hero:string,name:string)=>g.players[seat]?.hero===hero&&skill(g,seat,name)
const cards=(g:Game,i:number)=>[...g.players[i].hand,...g.players[i].equip]
const klass=(g:Game,id:number)=>{const type=cardMeta[g.cards[id].name]?.type;return type==='基本'?'基本':type==='延时'||type==='锦囊'?'锦囊':'装备'}
const announce=(g:Game,seat:number,name:string,to?:number,targets?:number[])=>emit(g,{type:'skill',from:seat,to,targets,label:name})
const marked=(g:Game,name:string)=>!!g.turn.btUsed?.[name]
const mark=(g:Game,name:string)=>{(g.turn.btUsed??={})[name]=true}

function offer(g:Game,seat:number,name:string,...next:Task[]) {
  ask(g,seat,'是否发动'+name+'？',[opt('invoke','发动'+name,...next),opt('pass','放弃发动')],{skill:name})
}
function revealTop(g:Game,n:number) {
  const ids:number[]=[]
  for(let i=0;i<n;i++){const id=takeTop(g);if(id===undefined)break;g.table.push(id);ids.push(id)}
  return ids
}
function awaken(g:Game,seat:number,name:string,gain:string){
  const p=g.players[seat];p.flags['bt'+name]=true;p.maxHp=Math.max(0,p.maxHp-1);p.hp=Math.min(p.hp,p.maxHp)
  p.flags.gainedSkills=[...new Set([...(p.flags.gainedSkills??[]),gain])];announce(g,seat,name)
  if(p.maxHp===0)push(g,{k:'forestDeath',to:seat,from:null,direct:true})
}
const hasIndulgence=(g:Game,to:number)=>g.players[to].judge.find(id=>(g.players[to].flags.delayedAs?.[id]??g.cards[id].name)==='乐不思蜀')
function activeTargets(g:Game,seat:number,name:string){
  if(name==='青囊')return order(g,seat).filter(i=>g.players[i].hp<g.players[i].maxHp&&!g.turn.btQingTargets?.includes(i))
  if(name==='国色')return order(g,seat).filter(i=>hasIndulgence(g,i)!==undefined)
  return others(g,seat).filter(i=>name!=='义绝'||g.players[i].hand.length)
}
function costs(g:Game,seat:number,name:string){
  if(name==='反间'||name==='青囊')return g.players[seat].hand
  if(name==='国色')return cards(g,seat).filter(id=>effectiveSuit(g,seat,id)==='方块')
  return cards(g,seat)
}

export function breakthroughOptions(g:Game,seat:number):Option[]{
  const result:Option[]=[]
  for(const [hero,name] of [['界关羽','义绝'],['界周瑜','反间'],['界黄盖','苦肉'],['界华佗','青囊'],['界大乔','国色']]){
    if(!has(g,seat,hero,name)||marked(g,name)||!costs(g,seat,name).length)continue
    if(name!=='苦肉'&&!activeTargets(g,seat,name).length)continue
    result.push(opt('skill:'+name,name+(name==='国色'?' · 移除乐不思蜀':''),{k:'btActive',seat,name}))
  }
  if(has(g,seat,'SP徐庶','荐言')&&!marked(g,'荐言')&&order(g,seat).some(i=>g.players[i].gender==='男'))
    result.push(opt('skill:荐言','荐言 · 指定类别或颜色',{k:'btRecommend',seat}))
  return result
}

export function breakthroughRange(g:Game,from:number,costs:number[]){
  return has(g,from,'界张飞','咆哮')&&g.active===from&&g.phase==='出牌阶段'&&!!g.turn.btSlashInPhase
    ||has(g,from,'界关羽','武圣')&&costs.length===1&&effectiveSuit(g,from,costs[0])==='方块'
    ||g.active===from&&g.turn.btSurrender&&costs.length>0&&costs.every(id=>red(g,id,from))
}
export function breakthroughDraw(g:Game,seat:number){
  const normal={k:'draw',seat,n:phaseDrawCount(g,seat,2)}
  if(has(g,seat,'界周瑜','英姿')){announce(g,seat,'英姿');draw(g,seat,phaseDrawCount(g,seat,3));return true}
  if(has(g,seat,'界张辽','突袭')){
    push(g,{k:'btRaid',seat,picks:[],count:normal.n});return true
  }
  if(has(g,seat,'界许褚','裸衣')){
    const ids=revealTop(g,3);reveal(g,'show','裸衣',ids,{seat})
    const allowed=ids.filter(id=>klass(g,id)==='基本'||cardMeta[g.cards[id].name].type==='武器'||g.cards[id].name==='决斗')
    if(!allowed.length){push(g,{k:'btNaked',seat,ids,allowed},normal);return true}
    ask(g,seat,'裸衣 · 是否获得符合条件的牌并放弃正常摸牌？',[
      opt('invoke','发动裸衣',{k:'btNaked',seat,ids,allowed,invoke:true}),
      opt('pass','正常摸牌',{k:'btNaked',seat,ids,allowed:[]},normal)],{skill:'裸衣',revealed:ids});return true
  }
  if(has(g,seat,'李典','恂恂')){
    ask(g,seat,'恂恂 · 私看并安排牌堆顶四张牌？',[opt('invoke','发动恂恂',{k:'btXunxun',seat},normal),opt('pass','正常摸牌',normal)],{skill:'恂恂'});return true
  }
  return false
}

export function breakthroughAfterDamage(g:Game,t:Task){
  const seat=t.to,p=g.players[seat],from=t.from
  if(!p.alive)return false
  if(has(g,seat,'界曹操','奸雄')){
    const ids=(t.physicals??(t.card===undefined?[]:[t.card])).filter((id:number)=>g.table.includes(id))
    offer(g,seat,'奸雄',{k:'moveHand',to:seat,cards:ids},{k:'draw',seat,n:1});return true
  }
  const names:Record<string,string>={界司马懿:'反馈',界夏侯惇:'刚烈',界郭嘉:'遗计'}
  const name=names[p.hero]
  if(!name||!skill(g,seat,name))return false
  push(g,...Array.from({length:t.n},()=>({k:'btInjured',seat,from,name})));return true
}

export function breakthroughGain(g:Game,seat:number,ids:number[]){
  if(has(g,seat,'界夏侯惇','清俭')&&!(g.active===seat&&g.phase==='摸牌阶段')&&ids.length)
    push(g,{k:'btStore',seat,ids:[...ids]})
}

function active(g:Game,t:Task):boolean{
  const {seat,name,to,card}=t
  switch(t.k){
    case 'btActive':
      chooseCards(g,seat,name,costs(g,seat,name),{k:'btActiveTarget',seat,name});break
    case 'btActiveTarget':
      if(name==='苦肉')push(g,{...t,k:'btActivePay'})
      else chooseSeats(g,seat,name,activeTargets(g,seat,name),{...t,k:'btActivePay'});break
    case 'btActivePay':{
      const suit=effectiveSuit(g,seat,card)
      announce(g,seat,name,to)
      if(name==='青囊'){
        (g.turn.btQingTargets??=[]).push(to);if(!red(g,card,seat))mark(g,name)
        push(g,{k:'heal',to,from:seat,n:1});discard(g,card);break
      }
      mark(g,name)
      if(name==='苦肉'){push(g,{k:'loseHp',to:seat,n:1});discard(g,card);break}
      if(name==='国色'){const delay=hasIndulgence(g,to);if(delay!==undefined){discard(g,card);discard(g,delay);draw(g,seat,1)}break}
      if(name==='义绝'){discard(g,card);chooseCards(g,to,name,g.players[to].hand,{...t,k:'btOath'},false);break}
      if(name==='反间'){
        reveal(g,'show',name,[card],{seat});moveToHand(g,to,card)
        ask(g,to,'反间 · 选择结算',[opt('lose','失去1点体力',{k:'loseHp',to,n:1}),
          opt('show','亮出手牌并弃置同花色牌',{k:'btShowSuit',to,seat,suit})],{skill:name});break
      }break
    }
    case 'btShowSuit':
      reveal(g,'show','反间',g.players[to].hand,{seat:to})
      for(const id of cards(g,to).filter(id=>effectiveSuit(g,to,id)===t.suit))discard(g,id)
      break
    case 'btOath':{
      reveal(g,'show','义绝',[card],{seat:to})
      if(red(g,card,to)){moveToHand(g,seat,card);if(g.players[to].hp<g.players[to].maxHp)offer(g,seat,'义绝',{k:'heal',from:seat,to,n:1})}
      else {(g.turn.btSilenced??={})[to]=true;(g.turn.btOath??={})[to]=seat}
      break
    }
    case 'btIron':
      (g.turn.btSilenced??={})[to]=true;announce(g,seat,'铁骑',to)
      push(g,{k:'judge',seat,then:{...t,k:'btIronSuit'}});break
    case 'btIronSuit':{
      const matching=cards(g,to).filter(id=>effectiveSuit(g,to,id)===effectiveSuit(g,seat,card))
      const stopped={...t.next,strike:{...t.next.strike,unavoidable:true}}
      if(!matching.length)push(g,stopped)
      else ask(g,to,'铁骑 · 弃同花色牌以保留出闪机会',[
        ...matching.map(id=>opt('card:'+id,label(g,id),{k:'discard',card:id},t.next)),
        opt('pass','放弃出闪',stopped)],{skill:'铁骑'});break
    }
    default:return false
  }
  return true
}

function events(g:Game,t:Task):boolean {
  if(t.btChecked)return false
  const seat:number=t.seat,to:number=t.to,from:number=t.from
  const steps:Task[]=[]
  let after=false
  switch(t.k){
    case 'startTurn':
      delete g.players[seat].flags.btSubstitute
      delete g.players[seat].flags.btNaked
      break
    case 'turnPreparation':{
      const p=g.players[seat]
      if(has(g,seat,'界吕蒙','勤学')&&!p.flags.bt勤学&&(p.flags.huishiReady==='勤学'||p.hand.length-p.hp>=(g.players.length>=7?2:3))){
        awaken(g,seat,'勤学','攻心')
        if(p.maxHp===0)return true
      }
      break
    }
    case 'playPhase':
      delete g.turn.btUsed;delete g.turn.btSlashInPhase
      break
    case 'btEndPlay':
      if(has(g,seat,'界张飞','替身'))offer(g,seat,'替身',{k:'btSubstitute',seat});return true
    case 'cardCommit':
      if(t.conversion==='国色'&&has(g,from,'界大乔','国色')){mark(g,'国色');after=true;steps.push({k:'draw',seat:from,n:1})}
      break
    case 'cardSlashGroup':{
      const all:number[]=t.targets??[]
      const seen=all.filter(i=>g.players[i].flags.btSubstitute)
      if(seen.length&&t.physicals?.length)(g.turn.btMiss??={})[t.playId]={seats:seen,ids:[...t.physicals]}
      if(g.active===from&&g.phase==='出牌阶段')g.turn.btSlashInPhase=true
      break
    }
    case 'useFinish':{
      const info=g.turn.btMiss?.[t.playId]
      if(info){
        delete g.turn.btMiss[t.playId]
        for(const i of info.seats)if(g.players[i].alive){
          const ids=info.ids.filter((id:number)=>g.table.includes(id)||g.discard.includes(id))
          if(ids.length)push(g,{k:'moveHand',to:i,cards:ids})
        }
      }
      break
    }
    case 'cardSlashDefend':
      if(g.active===from&&g.turn.btSurrender&&t.physicals?.length&&t.physicals.every((id:number)=>red(g,id,from))){
        push(g,{...t,btChecked:true,unavoidable:true});return true
      }
      break
    case 'payResponse':
      if(t.req?.seat!==g.active&&has(g,t.req?.seat,'界赵云','涯角')&&t.ids?.some((i:number)=>g.players[t.req.seat].hand.includes(i))){
        after=true;steps.push({k:'btYajiao',seat:t.req.seat,type:klass(g,t.ids[0])})
      }break
    case 'rejudge':{
      const j=t.judges?.[0]
      if(j!==undefined&&has(g,j,'界司马懿','鬼才')){
        const legal=cards(g,j).filter(id=>!jileiLocked(g,j,id))
        if(!legal.length)break
        const next={...t,judges:t.judges.slice(1)}
        ask(g,j,'鬼才 · 是否替换当前判定牌？',[
          ...legal.map(id=>opt('card:'+id,label(g,id),{k:'replaceJudge',seat:j,card:id,prev:t.card,next:{...next,card:id}})),
          opt('pass','保留判定牌',next)],{skill:'鬼才',revealed:[t.card]});return true
      }break
    }
    case 'loseHp':
      if(has(g,to,'界黄盖','诈降')){after=true;steps.push({k:'btSurrender',seat:to,n:t.n??1,boost:g.active===to&&g.phase==='出牌阶段'})}
      break
    case 'damage':{
      let extra=0
      if(!t.chain&&!t.windAmount&&from!=null&&['杀','决斗'].includes(t.name)&&g.players[from]?.flags.btNaked)extra++
      if(!t.chain&&!t.windAmount&&t.name==='杀'&&g.turn.btOath?.[to]===from&&from!=null&&t.physicals?.length===1&&effectiveSuit(g,from,t.physicals[0])==='红桃')extra++
      if(extra){push(g,{...t,n:(t.n??1)+extra,btChecked:true});return true}
      break
    }
    case 'afterDamage':
      if(from!=null){
        (g.turn.btDealt??={})[from]=true
        const record=g.turn.btMiss?.[t.playId]
        if(record)record.seats=record.seats.filter((i:number)=>i!==to)
        if(from!==to&&g.players[from].alive&&g.players[to].alive)
          for(const i of [from,to])if(has(g,i,'李典','忘隙'))
            for(let point=0;point<t.n;point++)steps.push({k:'btWangxi',seat:i,other:i===to?from:to})
        if(has(g,from,'SP徐庶','潜心')&&!g.players[from].flags.bt潜心&&(g.players[from].flags.huishiReady==='潜心'||g.players[from].hp<g.players[from].maxHp))awaken(g,from,'潜心','荐言')
        if(t.name==='杀'&&!t.chain&&from!==to&&g.players[to].alive){
          if(has(g,from,'界吕布','利驭'))steps.push({k:'btLiyu',seat:from,to})
          if(t.black&&has(g,from,'公孙瓒','趫猛')&&g.players[to].equip.length)steps.push({k:'btQiao',seat:from,to})
        }
      }break
    case 'endPhase':
      if(g.turn.btDealt?.[seat])for(const i of others(g,seat))if(has(g,i,'SP徐庶','诛害')&&canSlash(g,i,seat))
        steps.push({k:'response',name:'杀',seat:i,useSlashTo:seat,prompt:'诛害 · 是否对造成过伤害的角色使用杀？',success:[{k:'cardFollowSlash',from:i,to:seat}],failure:[]})
      break
    case 'nextTurn':
      for(const i of order(g,g.active)){
        const flags=g.players[i].flags
        if(flags.btHidden?.length){const ids:number[]=flags.btHidden;delete flags.btHidden;addToHand(g,i,...ids)}
        if(flags.btReserve?.length)steps.push({k:'btDistribute',seat:i})
      }break
    case 'cardCounter':{
      const play=currentPlay(g,t.playId)
      if(!play)break
      if(g.turn.btShield?.[t.playId]?.includes(to)){
        targetResult(g,t.playId,t.targetKey,'prevented','奋威');return true
      }
      break
    }
    case 'cardEffect':case 'judge':{
      const delayed=t.k==='judge'&&t.then?.k==='cardDelayedResult',i=delayed?t.seat:t.to
      const play=currentPlay(g,t.playId)
      if((delayed||t.k==='cardEffect'&&from!==i&&(play?.targets.length===1||play?.name==='借刀杀人'))&&has(g,i,'界陆逊','谦逊')&&g.players[i].hand.length)
        steps.push({k:'btModest',seat:i})
      break
    }
    case 'lianying':
      if(has(g,seat,'界陆逊','连营')){
        push(g,{k:'btLink',seat,picks:[],limit:t.btLost??1});return true
      }break
    case 'forestBurial':{
      const p=g.players[to]
      for(const key of ['btReserve','btHidden']){
        const ids:number[]=p.flags[key]??[];delete p.flags[key];for(const card of ids)discard(g,card)
      }break
    }
  }
  if(!steps.length)return false
  const next={...t,btChecked:true}
  if(after)push(g,next,...steps);else push(g,...steps,next)
  return true
}

function drawSkills(g:Game,t:Task):boolean {
  const {seat,card,to}=t,p=g.players[seat]
  switch(t.k){
    case 'btRaid':{
      const available=others(g,seat).filter(i=>!t.picks.includes(i)&&g.players[i].hand.length)
      const done={...t,k:'btRaidTake'}
      if(t.picks.length===t.count||!available.length){push(g,done);break}
      ask(g,seat,'突袭 · 每选一人少摸一张',[
        ...available.map(i=>opt('target:'+i,g.players[i].name,{...t,picks:[...t.picks,i]})),
        opt('done','按已选数量结算',done)],{skill:'突袭',selectedSeats:t.picks});break
    }
    case 'btRaidTake':
      draw(g,seat,t.count-t.picks.length)
      for(const i of t.picks)push(g,{k:'raidOne',seat,to:i});break
    case 'btNaked':
      if(t.invoke){p.flags.btNaked=true;announce(g,seat,'裸衣')}
      for(const id of t.ids){if(t.allowed.includes(id))moveToHand(g,seat,id);else discard(g,id)}break
    case 'btXunxun':{
      const ids=t.ids??revealTop(g,4),top:number[]=t.top??[],bottom:number[]=t.bottom??[]
      if(!t.ids)rememberLook(g,seat,ids,'恂恂')
      const left:number[]=ids.filter((id:number)=>!top.includes(id)&&!bottom.includes(id))
      if(!left.length){for(const id of ids)remove(g,id);g.pile.push(...top.toReversed());g.pile.unshift(...bottom.toReversed());break}
      const chooseTop=top.length<Math.min(2,ids.length)
      ask(g,seat,'恂恂 · 选择'+(chooseTop?'堆顶':'堆底')+'第'+((chooseTop?top:bottom).length+1)+'张牌',
        left.map(id=>opt('card:'+id,label(g,id),{...t,ids,top:chooseTop?[...top,id]:top,bottom:chooseTop?bottom:[...bottom,id]})),{skill:'恂恂',revealed:ids});break
    }
    case 'btInjured':
      if(!p.alive)break
      if(t.name==='遗计')offer(g,seat,'遗计',{k:'btYijiDraw',seat})
      else if(t.from!=null&&g.players[t.from].alive){
        if(t.name==='刚烈')offer(g,seat,'刚烈',{k:'judge',seat,then:{k:'btGangLie',seat,from:t.from}})
        else if(cards(g,t.from).length)chooseZone(g,seat,t.from,'反馈',{k:'btTake',seat},'he',true)
      }break
    case 'btGangLie':
      if(!g.players[t.from].alive)break
      if(red(g,card,seat))push(g,{k:'damage',from:seat,to:t.from,n:1,name:'刚烈'})
      else chooseZone(g,seat,t.from,'刚烈',{k:'discard'},'he');break
    case 'btTake':moveToHand(g,seat,card);break
    case 'btYijiDraw':draw(g,seat,2);push(g,{k:'btYijiGive',seat,remaining:2});break
    case 'btYijiGive':
      if(t.remaining&&p.hand.length)chooseCards(g,seat,'遗计',p.hand,{...t,k:'btYijiWho'});break
    case 'btYijiWho':chooseSeats(g,seat,'遗计',others(g,seat),{...t,k:'btYijiMove'},false);break
    case 'btYijiMove':moveToHand(g,to,card);push(g,{...t,k:'btYijiGive',remaining:t.remaining-1});break
    case 'btYajiao':offer(g,seat,'涯角',{...t,k:'btYajiaoTop'});break
    case 'btYajiaoTop':{
      const [id]=revealTop(g,1);if(id===undefined)break
      reveal(g,'show','涯角',[id],{seat});chooseSeats(g,seat,'涯角',order(g,seat),{...t,k:'btYajiaoGive',card:id},false);break
    }
    case 'btYajiaoGive':
      moveToHand(g,to,card)
      if(klass(g,card)!==t.type)chooseCards(g,seat,'涯角',cards(g,seat),{k:'discard'},false)
      break
    case 'btStore':{
      if(!p.alive)break
      const valid=t.ids.filter((id:number)=>p.hand.includes(id));if(!valid.length)break
      chooseCards(g,seat,'清俭',valid,{...t,k:'btStoreOne'});break
    }
    case 'btStoreOne':remove(g,card);(p.flags.btReserve??=[]).push(card);push(g,{...t,k:'btStore'});break
    case 'btDistribute':{
      const ids:number[]=p.flags.btReserve??[]
      if(ids.length&&others(g,seat).length)chooseCards(g,seat,'清俭',ids,{k:'btReserveWho',seat},false);break
    }
    case 'btReserveWho':chooseSeats(g,seat,'清俭',others(g,seat),{...t,k:'btReserveGive'},false);break
    case 'btReserveGive':
      p.flags.btReserve=p.flags.btReserve.filter((id:number)=>id!==card);addToHand(g,to,card);push(g,{k:'btDistribute',seat});break
    default:return false
  }return true
}

function otherSkills(g:Game,t:Task):boolean {
  const {seat,to,card}=t,p=g.players[seat]
  switch(t.k){
    case 'btSurrender':
      if(p.alive){announce(g,seat,'诈降');draw(g,seat,3*t.n)
        if(t.boost){g.turn.moreSlashes=(g.turn.moreSlashes??0)+t.n;g.turn.btSurrender=true}}
      break
    case 'btSubstitute':
      p.flags.btSubstitute=true;announce(g,seat,'替身')
      for(const id of cards(g,seat)){
        if(klass(g,id)==='锦囊'||cardMeta[g.cards[id].name].type.endsWith('马'))discard(g,id)
      }break
    case 'btWangxi':
      if(p.alive&&g.players[t.other].alive)offer(g,seat,'忘隙',{k:'draw',seat,n:1},{k:'draw',seat:t.other,n:1});break
    case 'btQiao':
      chooseCards(g,seat,'趫猛',g.players[to].equip,{...t,k:'btQiaoTake'});break
    case 'btQiaoTake':
      discard(g,card)
      if(cardMeta[g.cards[card].name].type.endsWith('马')&&g.discard.includes(card))moveToHand(g,seat,card)
      break
    case 'btLiyu':
      if(cards(g,to).length+g.players[to].judge.length)chooseZone(g,seat,to,'利驭',{...t,k:'btLoot'},'hej',true);break
    case 'btLoot':
      moveToHand(g,seat,card)
      if(klass(g,card)!=='装备'){draw(g,to,1);break}
      {
        const valid=others(g,seat).filter(i=>i!==to&&!(skill(g,i,'空城')&&g.players[i].flags.mouFate!=='success'&&!g.players[i].hand.length))
        if(valid.length)chooseSeats(g,to,'利驭',valid,{k:'btDuel',seat},false)
      }break
    case 'btDuel':
      // A generated Duel is a normal, counterable trick with no physical cost.
      push(g,{k:'cardCommit',from:seat,name:'决斗',costs:[],chosen:[to],conversion:'利驭'});break
    case 'btModest':offer(g,seat,'谦逊',{k:'btHide',seat});break
    case 'btHide':{
      const ids=[...p.hand];(p.flags.btHidden??=[]).push(...ids)
      for(const id of ids)remove(g,id)
      break
    }
    case 'btLink':case 'btFenwei':{
      const isLink=t.k==='btLink',picks:number[]=t.picks
      const all:number[]=isLink?order(g,seat):t.targets
      const max=isLink?Math.min(t.limit,all.length):all.length
      const done={...t,k:isLink?'btLinkDraw':'btFenweiPay'}
      const name=isLink?'连营':'奋威'
      if(picks.length>=max){push(g,done);break}
      const opts=all.filter(i=>!picks.includes(i)).map(i=>opt('target:'+i,g.players[i].name,{...t,picks:[...picks,i]}))
      opts.push(picks.length?opt('done','完成选择',done):opt('pass','放弃发动'))
      ask(g,seat,name+' · 选择角色',opts,{skill:name,selectedSeats:picks});break
    }
    case 'btLinkDraw':
      for(const i of t.picks)if(g.players[i].alive)draw(g,i,1);break
    case 'btFenweiPay':
      p.flags.btFenwei=true;announce(g,seat,'奋威',undefined,t.picks);(g.turn.btShield??={})[t.id]=[...new Set([...(g.turn.btShield?.[t.id]??[]),...t.picks])];break
    case 'btRecommend':
      ask(g,seat,'荐言 · 选择要寻找的牌',['基本','锦囊','装备','红色','黑色'].map(choice=>opt('choose:'+choice,choice,{k:'btSearch',seat,choice})),{skill:'荐言'});break
    case 'btSearch':{
      mark(g,'荐言');announce(g,seat,'荐言');const ids:number[]=[]
      let found:number|undefined
      while(g.pile.length||g.discard.length){
        const [id]=revealTop(g,1);if(id===undefined)break
        ids.push(id)
        if(klass(g,id)===t.choice||(red(g,id)?'红色':'黑色')===t.choice){found=id;break}
      }
      if(ids.length)reveal(g,'show','荐言',ids,{seat})
      if(found===undefined){for(const id of ids)discard(g,id);break}
      chooseSeats(g,seat,'荐言',order(g,seat).filter(i=>g.players[i].gender==='男'),{k:'btRecommendGive',seat,card:found,ids},false);break
    }
    case 'btRecommendGive':
      moveToHand(g,to,card);for(const id of t.ids)if(id!==card)discard(g,id);break
    default:return false
  }
  return true
}

export function handleBreakthrough(g:Game,t:Task):boolean {
  // Each settlement task is one movement batch. Multiple card removals in that task
  // count together for the mobile version of 连营.
  g.turn.btStep=(g.turn.btStep??0)+1
  if(t.k==='btEndPlay')return events(g,t)
  if(t.k.startsWith('bt'))return active(g,t)||drawSkills(g,t)||otherSkills(g,t)
  return events(g,t)
}
