import {act,createGame,getDecision,settle,type Game} from '../engine'
import {push,remove} from '../shared'
import {heroesForRuleset} from '../catalog'
import {chooseHeuristicOption} from './bot'

export const lessons=[
  {id:'basic',name:'基本牌',goal:'你受伤了。使用手里的桃回复一点体力。'},
  {id:'trick',name:'锦囊',goal:'使用决斗，击败一号位右侧的残血反贼。对方手中无杀。'},
  {id:'range',name:'装备与距离',goal:'孙权在两个座位之外。装备武器，再用杀击败他。'},
  {id:'skill',name:'武将技能',goal:'你是赵云，手中只有闪。用龙胆将闪当杀击败邻座敌将。'},
  {id:'identity',name:'身份推理',goal:'你是忠臣。主公只剩一点体力，上一回合是二号席攻击了主公。选择目标并击败最后一名反贼。'},
] as const

const puzzles=[
  {id:'wine',name:'温酒斩将',goal:'在本回合击败两点体力的敌将。你只有一张杀。'},
  {id:'vine',name:'火破藤甲',goal:'对面有藤甲和两点体力。用手里的牌在本回合击败敌将。'},
  {id:'reach',name:'隔岸一击',goal:'敌方主将在两个座位之外。设法在本回合击败他。'},
  {id:'pierce',name:'破甲',goal:'用手里的黑杀击败装备仁王盾的敌将。'},
] as const
type ChallengeId=(typeof lessons)[number]['id']|(typeof puzzles)[number]['id']
export function weekOf(date=new Date()){
  const d=new Date(date); d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7)
  return d.toISOString().slice(0,10)
}
export function weekly(week=weekOf()){
  const index=Math.floor(Date.parse(week+'T00:00:00Z')/604800000)
  if(!Number.isFinite(index))throw Error('无效的周次')
  return puzzles[((index%puzzles.length)+puzzles.length)%puzzles.length]
}
function place(g:Game,seat:number,name:string,zone:'hand'|'equip'='hand',suit?:string){
  const id=g.pile.find(i=>g.cards[i].name===name&&(!suit||g.cards[i].suit===suit))
  if(id===undefined)throw Error('缺少情景用牌 '+name)
  remove(g,id);g.players[seat][zone].push(id)
}
function target(id:ChallengeId){return id==='range'||id==='reach'?2:1}
export function startChallenge(id:ChallengeId,seed=20261207){
  const g=createGame(['你','二号席','三号席','四号席','五号席'],seed,'standard','random','identity')
  g.decision=null;g.stack=[];g.round=1;g.turns=1;g.active=0;g.phase='出牌阶段';g.turn={slashes:0}
  g.log=[];g.memory={start:'deal',archived:0,rows:[]}
  const t=target(id)
  for(const [i,p] of g.players.entries()){
    const name=i===0&&id==='skill'?'赵云':['张飞','吕蒙','孙权','马超','夏侯惇'][i]
    const h=heroesForRuleset('standard').find(h=>h.name===name)!
    Object.assign(p,{hero:name,hp:h.hp,maxHp:h.hp,faction:h.faction,gender:h.gender,role:i===t?'反贼':i===3?'主公':'忠臣'})
  }
  // Authored positions begin in a live play phase with physical cards from the shuffled deck.
  g.players[t].hp=id==='wine'||id==='vine'?2:1
  if(id==='basic'){g.players[0].hp--;place(g,0,'桃')}
  else if(id==='trick')place(g,0,'决斗')
  else if(id==='skill')place(g,0,'闪')
  else if(id==='vine'){place(g,0,'杀');place(g,0,'火杀');place(g,t,'藤甲','equip')}
  else {
    if(id==='range'||id==='reach')place(g,0,'青龙偃月刀')
    if(id==='wine')place(g,0,'酒')
    if(id==='pierce'){place(g,0,'青釭剑');place(g,t,'仁王盾','equip')}
    if(id==='identity'){g.players[3].hp=1;g.log.push('上一回合，二号席对主公造成了 1 点伤害。')}
    place(g,0,'杀','hand','黑桃')
  }
  push(g,{k:'play',seat:0})
  return settle(g)
}
export function challengeResult(g:Game,id:ChallengeId):'win'|'lose'|null{
  if(id==='basic'?g.players[0].hp===g.players[0].maxHp:g.winner==='主公与忠臣'&&!g.players[target(id)].alive)return 'win'
  return !g.decision||g.winner||g.turns!==1?'lose':null
}
export function challengeAct(g:Game,id:ChallengeId,option:string){
  const d=getDecision(g)
  if(challengeResult(g,id)||!d||d.seat!==0)throw Error('本题不接受该操作')
  act(g,0,d.id,option)
  for(let n=0;n<30&&!challengeResult(g,id)&&g.decision&&g.decision.seat!==0;n++){
    const next=g.decision
    act(g,next.seat,next.id,chooseHeuristicOption(g))
  }
}
export function verifyWeekly(week:string,choices:unknown){
  if(!Array.isArray(choices)||choices.length<1||choices.length>64||choices.some(s=>typeof s!=='string'||s.length>96))throw Error('操作记录无效')
  const {id}=weekly(week),g=startChallenge(id)
  for(const choice of choices)challengeAct(g,id,choice)
  if(challengeResult(g,id)!=='win')throw Error('未达成当周残局的胜利条件')
  return {turns:g.turns,hpLoss:g.stats?.seats[0].taken??0,actions:choices.length}
}
