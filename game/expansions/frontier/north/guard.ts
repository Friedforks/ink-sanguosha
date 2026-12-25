import { ask,discard,draw,emit,opt,order,push,random,skill } from '../../../shared'
import { chooseSeat,targetsOf } from '../../choices'
import type { Game,Task } from '../../../types'
import type { FrontierRules } from '../contract'
import { owns } from '../helpers'
import { addArmor } from '../armor'
import { announce,atPhase,payable,spend,spent } from './tools'


function unmarked(g:Game,seat:number){
  return targetsOf(g,seat).filter(i=>!g.players[i].flags.northAnguoPast)
}
function removeAnguo(g:Game,seat:number){
  const p=g.players[seat],to=p.flags.northGuard
  if(to!=null)delete g.players[to].flags.northAnguo
  delete p.flags.northGuard
}
const zhu:FrontierRules={
  handle(g,t){
    const {seat,to}=t,p=g.players[seat],ally=g.players[to]
    switch(t.k){
      case 'deal':
        for(const seat of order(g,g.active).reverse())
          if(owns(g,seat,505,'安国'))push(g,{k:'northGuard',seat,initial:true})
        return false
      case 'playPhase':
        return p.flags.northGuard!=null&&owns(g,seat,505,'安国')&&atPhase(g,t,{k:'northGuard',seat})
      case 'northGuard':
        chooseSeat(g,seat,'安国',t.initial?'选择守护对象':'是否改换守护对象？',unmarked(g,seat),{k:'northMarkGuard',seat},!t.initial)
        return true
      case 'northMarkGuard':
        if(!ally.alive||ally.flags.northAnguoPast||!owns(g,seat,505,'安国'))return true
        removeAnguo(g,seat)
        p.flags.northGuard=to
        ally.flags.northAnguo=seat
        ally.flags.northAnguoPast=true
        announce(g,seat,'安国',to)
        return true
      case 'dying':{
        const defender=ally?.flags.northAnguo
        if(defender==null||!ally.alive||ally.hp>0||!owns(g,defender,505,'安国'))return false
        removeAnguo(g,defender)
        announce(g,defender,'安国',to)
        push(g,{k:'heal',from:defender,to,n:1-ally.hp},{k:'northGuardPay',seat:defender,to},t)
        return true
      }
      case 'northGuardPay':{
        const opts=[]
        if(p.hp>1)opts.push(opt('lose','体力降至一点',{k:'loseHp',from:null,to:seat,n:p.hp-1}))
        if(p.maxHp>1)opts.push(opt('max','体力上限降至一点',{k:'northGuardMax',seat}))
        push(g,{k:'northArmor',seat:to,n:1})
        if(opts.length)ask(g,seat,'安国 · 选择要支付的代价',opts,{skill:'安国'})
        return true
      }
      case 'northGuardMax':
        p.maxHp=1;p.hp=Math.min(1,p.hp)
        emit(g,{type:'status',to:seat,label:'体力上限降为一'})
        return true
      case 'northArmor':addArmor(g,seat,t.n);return true
    }
    return false
  },
  beforeHp(g,t,n){
    const p=g.players[t.to],ally=p.flags.northGuard
    if(ally==null||n<p.hp||t.from===ally||!owns(g,t.to,505,'安国')||!g.players[ally].alive)return n
    announce(g,t.to,'安国',ally)
    return 0
  },
  death(g,seat){
    const source=g.players[seat].flags.northAnguo
    if(source!=null)removeAnguo(g,source)
    removeAnguo(g,seat)
  },
  status(g,seat,_private,add){
    const sourceSeat=g.players[seat].flags.northAnguo
    if(sourceSeat!=null)add({id:'north-anguo',label:'安国',tone:'positive',sourceSeat,detail:'手牌上限等于体力上限。濒死时移去标记并回复至一点体力。'})
  }
}

const qian:FrontierRules={
  options(g,seat,list){
    if(owns(g,seat,558,'势吓')&&!spent(g,seat,'势吓')&&g.players[seat].hand.length&&
      targetsOf(g,seat).some(i=>g.players[i].hand.length&&!skill(g,i,'谦节')))
      list.push(opt('skill:势吓','势吓 · 拼点',{k:'northThreat',seat}))
  },
  discarded(g,seat){
    if(seat!=null&&owns(g,seat,558,'镇抚'))(g.turn.northDiscarded??={})[seat]=true
  },
  handle(g,t){
    const {seat,to}=t
    switch(t.k){
      case 'northThreat':
        chooseSeat(g,seat,'势吓','选择拼点对象',targetsOf(g,seat).filter(i=>g.players[i].hand.length&&!skill(g,i,'谦节')),{k:'northContest',seat})
        return true
      case 'northContest':
        spend(g,seat,'势吓')
        push(g,{k:'fireContestStart',seat,to,name:'势吓',after:{k:'northContestEnd',seat,to}})
        return true
      case 'northContestEnd':{
        if(t.won){
          const marks=g.players[to].flags.northThreat??={}
          marks[seat]=g.turns
        }else{
          const ids=payable(g,seat)
          if(ids.length)discard(g,ids[Math.floor(random(g)*ids.length)])
        }
        return true
      }
      case 'endPhase':return !!g.turn.northDiscarded?.[seat]&&owns(g,seat,558,'镇抚')&&atPhase(g,t,{k:'northSoothe',seat})
      case 'northSoothe':
        chooseSeat(g,seat,'镇抚','令其他角色获得一点护甲',targetsOf(g,seat),{k:'northSootheGive',seat})
        return true
      case 'northSootheGive':announce(g,seat,'镇抚',to);addArmor(g,to,1);return true
      case 'nextTurn':
        delete g.players[seat].flags.northThreat
        return false
    }
    return false
  },
  beforeHp(g,t,n){
    const threats=g.players[t.from]?.flags.northThreat
    if(!threats)return n
    const source=Object.keys(threats).map(Number).find(i=>i===t.to||g.competition&&g.players[i].role===g.players[t.to].role)
    if(source==null)return n
    announce(g,source,'势吓',t.from)
    return 0
  },
  status(g,seat,_private,add){
    const marks=g.players[seat].flags.northThreat
    if(marks)for(const key of Object.keys(marks))add({id:'north-threat-'+key,label:'势吓',tone:'negative',sourceSeat:Number(key),detail:'对拼点胜者造成的伤害被防止，组队局保护其全队，持续至本席下回合结束。'})
  }
}

const hu:FrontierRules={
  handle(g,t){
    const {seat,to}=t,p=g.players[seat]
    switch(t.k){
      case 'deal':
        for(const seat of order(g,g.active).reverse())if(owns(g,seat,573,'义烈'))push(g,{k:'northSentry',seat})
        return false
      case 'northSentry':
        chooseSeat(g,seat,'义烈','选择一名要守护的角色',targetsOf(g,seat),{k:'northProtect',seat},false)
        return true
      case 'northProtect':
        p.flags.northProtected=to
        announce(g,seat,'义烈',to)
        return true
      case 'endPhase':return !!p.flags.northLie&&owns(g,seat,573,'义烈')&&atPhase(g,t,{k:'northPayLie',seat})
      case 'northPayLie':{
        const n=p.flags.northLie
        announce(g,seat,'义烈',seat,n)
        push(g,{k:'draw',seat,n:1},{k:'loseHp',from:null,to:seat,n},{k:'northClearLie',seat})
        return true
      }
      case 'northClearLie':delete p.flags.northLie;return true
    }
    return false
  },
  beforeHp(g,t,n){
    for(const seat of order(g,g.active)){
      const f=g.players[seat].flags
      if(f.northProtected===t.to&&!f.northLie&&owns(g,seat,573,'义烈')){
        f.northLie=n
        announce(g,seat,'义烈',t.to,n)
        return 0
      }
    }
    return n
  },
  event(g,e){
    if(e.type!=='damage'||e.from==null||e.from===e.to)return
    for(const seat of order(g,g.active).reverse()){
      const p=g.players[seat]
      if(p.flags.northProtected===e.from&&p.hp<p.maxHp&&owns(g,seat,573,'义烈'))
        push(g,{k:'skillEvent',seat,name:'义烈'},{k:'heal',from:seat,to:seat,n:1})
    }
  },
  status(g,seat,_private,add){
    const n=g.players[seat].flags.northLie
    if(n)add({id:'north-lie',label:'烈',value:n,tone:'negative',detail:'结束阶段摸一张并失去等量体力，随后清除。'})
    const sourceSeat=g.players.findIndex(p=>p.alive&&p.flags.northProtected===seat)
    if(sourceSeat>=0)add({id:'north-protect',label:'义烈',sourceSeat,tone:'positive',detail:'守护者没有烈时，防止本次伤害。你伤害他人后，守护者回复一点。'})
  }
}

function panxiang(g:Game,t:Task,seat:number){
  const to=t.to,last=g.players[seat].flags.northStep?.[to]
  const opts=[]
  const next={...t,northPan:[...t.northPan??[],seat]}
  if(last!=='less')opts.push(opt('less','伤害减一，来源摸两张',{k:'northAdjust',seat,mode:'less',next}))
  if(last!=='more')opts.push(opt('more','伤害加一，受伤者摸三张',{k:'northAdjust',seat,mode:'more',next}))
  ask(g,seat,'蹒襄 · '+g.players[to].name+' 将受到 '+(t.n??1)+' 点伤害',[...opts,opt('pass','放弃',next)],{skill:'蹒襄'})
}
const sima:FrontierRules={
  handle(g,t){
    if(t.k==='damage'&&g.players[t.to]?.alive&&(t.n??1)>0){
      const seat=order(g,g.active).find(i=>!t.northPan?.includes(i)&&owns(g,i,588,'蹒襄'))
      if(seat==null)return false
      panxiang(g,t,seat)
      return true
    }
    const {seat,next}=t
    if(t.k==='northAdjust'){
      const less=t.mode==='less'
      ;(g.players[seat].flags.northStep??={})[next.to]=t.mode
      announce(g,seat,'蹒襄',next.to)
      next.n=(next.n??1)+(less?-1:1)
      if(next.n>0)push(g,next)
      else push(g,{k:'useTargetResult',playId:next.playId,targetKey:next.targetKey,to:next.to,result:'prevented',label:'蹒襄防止'})
      const drawSeat=less?next.from:next.to
      if(drawSeat!=null&&g.players[drawSeat].alive)draw(g,drawSeat,less?2:3)
      return true
    }
    if(t.k!=='northChenje')return false
    const p=g.players[seat]
    if(owns(g,seat,588,'臣节')&&owns(g,seat,588,'蹒襄')){
      announce(g,seat,'臣节')
      push(g,{k:'discard',cards:[...p.hand,...p.equip,...p.judge]},{k:'draw',seat,n:4})
    }
    return true
  },
  death(g,dead){
    for(const seat of order(g,g.active).reverse())if(g.players[seat].flags.northStep?.[dead])push(g,{k:'northChenje',seat})
  }
}
export const guard=[zhu,qian,hu,sima]
