/**
 * Public short-horizon tactical planner. At each decision we solve a new
 * expectimax over own visible cards, one focal victim and linked bystanders.
 * The engine's current menu is authoritative. Continuations are approximations
 * and are never submitted without re-planning against a new legal menu.
 */
import {cardMeta,heroesForRuleset} from '../../game/catalog';
import type {getDecision,view} from '../../game/engine';
type B=ReturnType<typeof view>;
type P=B['players'][number];
type D=NonNullable<ReturnType<typeof getDecision>>;
type C=NonNullable<P['hand']>[number];
const skills=new Map(heroesForRuleset('all').map(h=>[h.name,new Set(h.skills.map(s=>s.name))]));
const has=(p:P,s:string)=>!p.silenced && !!skills.get(p.hero)?.has(s);
const type=(s:string)=>cardMeta[s]?.type;
const equip=(p:P,k:string)=>p.equip.find(c=>type(c.name)===k)?.name??'';
const slash=(s:string)=>/^(?:雷|火)?杀$/.test(s);
const black=(c:C)=>c.suit==='梅花'||c.suit==='黑桃';
const aoe=(s:string)=>s==='南蛮入侵'||s==='万箭齐发';
const strip=(s:string)=>s==='过河拆桥'||s==='顺手牵羊';
const delayed=(s:string)=>s==='乐不思蜀'||s==='兵粮寸断';
const elemental=(s:string)=>s==='火杀'||s==='雷杀'||s==='火攻';
const focused=(s:string)=>slash(s)||s==='决斗'||s==='火攻'||strip(s)||delayed(s);
const planCard=(s:string)=>focused(s)||s==='酒'||s==='铁索连环'||aoe(s)||type(s)==='武器'||type(s)==='-1马';
const key=(c:C)=>'card:'+c.id;
const NEG=-1e6;
type State={
  hp:number,h:number,armor:string,horse:boolean,weap:string,minus:boolean,drunk:boolean,
  slashUsed:boolean,chain:boolean,removed:number
};
type Route={id:string,seat:number,score:number,zone?:string};
type Ctx={b:B,m:P,hand:C[],ps:P[],rel:number[],lord:number,living:P[],threat:number[],oldMiss:number[],
  weapon:string,low:boolean,suits:number,hasDrink:boolean,};
function setup(b:B,d:D,rel:number[],used:ReadonlySet<string>):Ctx{
  const ps=b.players,m=ps[d.seat],hand=m.hand??[],lord=ps.findIndex(p=>p.role==='主公'),living=ps.filter(p=>p.alive);
  // After an unanswered hit a large hand is weaker evidence of another dodge.
  // Reset on any subsequent publicly observed draw.
  const oldMiss=ps.map(()=>1);
  for(let i=Math.max(0,b.events.length-45);i<b.events.length;i++){
    const e=b.events[i];
    if(e.to==null)continue;
    if(e.type==='draw')oldMiss[e.to]=1;
    if(e.type==='damage'&&/^(杀|雷杀|火杀|万箭齐发)$/.test(e.label)&&e.chainOrigin==null)oldMiss[e.to]=.47;
  }
  const threat=ps.map(p=>{
    if(p.seat===lord)return rel[lord]<0?3.1:-(p.hp<=2?4.8:2.1);
    if(p===m)return -1.3;
    const r=rel[p.seat];
    return -r*(r>0?1.3:1);
  });
  const suit=new Set(hand.filter(c=>!['桃','无懈可击','闪','酒','火攻'].includes(c.name)).map(c=>c.suit));
  return {b,ps,m,hand,rel,lord,living,threat,oldMiss,weapon:equip(m,'武器'),low:m.hp<=1,
    suits:suit.size,hasDrink:Array.from(used).some(id=>id.startsWith('card:')&&
      !hand.some(c=>key(c)===id))&&wineActive(b,m.seat)};
}
function wineActive(b:B,seat:number){
  for(let i=b.events.length-1;i>=Math.max(0,b.events.length-35);i--){
    const e=b.events[i];
    if(e.type!=='card'||e.stage!=='start'||e.from!==seat)continue;
    if(slash(e.label))return false;
    if(e.label==='酒')return true;
  }
  return false;
}
function initial(ctx:Ctx,p:P):State{
  return {hp:p.hp,h:p.handCount,armor:equip(p,'防具'),horse:!!equip(p,'+1马'),weap:ctx.weapon,
    minus:!!equip(ctx.m,'-1马'),drunk:ctx.hasDrink,slashUsed:false,chain:!!p.chained,removed:0};
}
function dist(x:Ctx,p:P,s:State){
  const i=Math.abs(x.living.indexOf(x.m)-x.living.indexOf(p));
  const n=(flag:boolean)=>flag?1:0;
  return Math.max(1,Math.min(i,x.living.length-i)+n(s.horse)+n(has(p,'飞影'))+
    n(has(p,'义从')&&s.hp<=2)-n(s.minus)-n(has(x.m,'马术'))-n(has(x.m,'义从')&&x.m.hp>2));
}
function adjusted(p:P,armor:string,n:number,nature:string){
  if(p.fog&&nature!=='雷杀')return 0;
  if((nature==='火杀'||nature==='火攻')&&has(p,'浴火'))return 0;
  if(nature==='火杀'||nature==='火攻')n+=Number(armor==='藤甲')+Number(!!p.gale);
  return armor==='白银狮子'?Math.min(1,n):n;
}
function impact(x:Ctx,p:P,hp:number,n:number,h:number){
  if(n<=0)return 0;
  const fatal=n>=hp;
  let gain=Math.min(n,hp)*1.45;
  if(fatal){
    const finish=p.seat===x.lord?7:2.6;
    gain+=finish*(has(p,'涅槃')||has(p,'不屈')?.56:1)*Math.pow(.93,h);
    if(n>hp)gain+=.45;
  }else if(has(p,'归心')||has(p,'遗计')||has(p,'节命')||has(p,'反馈')||has(p,'放逐'))gain*=.46;
  else if(has(p,'奸雄')||has(p,'刚烈')||has(p,'智愚'))gain*=.74;
  return x.threat[p.seat]*gain-(p!==x.m&&has(p,'武魂')&&x.threat[p.seat]>0?(fatal?2:.5):0);
}
function hit(x:Ctx,p:P,s:State,name:string,n:number,ignore=false){
  n=adjusted(p,ignore?'':s.armor,n,name);
  let value=impact(x,p,s.hp,n,s.h);
  if(n&&elemental(name)&&s.chain){
    for(const q of x.living)if(q!==p&&q.chained){
      const spread=adjusted(q,equip(q,'防具'),n,name);
      value+=impact(x,q,q.hp,spread,q.handCount);
    }
  }
  return {n,value};
}
// Simple public response belief; no hidden card assignment. The two-tail
// form accounts for double responses (无双 and 肉林) under independent draws.
function atLeast(h:number,p:number,twice=false){
  if(!h)return 0;
  return Math.max(0,1-(1-p)**h-(twice?h*p*(1-p)**(h-1):0));
}
function dodge(x:Ctx,p:P,s:State,ignore:boolean,arrow=false){
  const rate=has(p,'倾国')?.54:has(p,'龙胆')?.38:has(p,'龙魂')?.31:.19;
  const twice=!arrow&&(has(x.m,'无双')||has(x.m,'肉林')&&p.gender==='女'||has(p,'肉林')&&x.m.gender==='女');
  const bagua=!ignore&&(s.armor==='八卦阵'||(!s.armor&&has(p,'八阵')));
  const first=atLeast(s.h,rate)*x.oldMiss[p.seat];
  const both=atLeast(s.h,rate,true)*x.oldMiss[p.seat];
  let chance=twice?(bagua?.25+.5*first+.25*both:both):(bagua?.5+.5*first:first);
  if(!arrow&&has(x.m,'铁骑'))chance*=.57;
  return Math.min(.97,chance);
}
function area(x:Ctx,c:C){
  let net=0;
  for(const p of x.living){
    if(p===x.m||has(p,'帷幕')&&black(c)||equip(p,'防具')==='藤甲'||has(p,'无言'))continue;
    if(c.name==='南蛮入侵'&&(has(p,'祸首')||has(p,'巨象')))continue;
    const defense=c.name==='万箭齐发'?dodge(x,p,initial(x,p),false,true):atLeast(p.handCount,.28);
    net+=(1-defense)*impact(x,p,p.hp,adjusted(p,equip(p,'防具'),1,c.name),p.handCount)+.28*defense*x.threat[p.seat];
  }
  return has(x.m,'无言')?-.5:net*.83-.21;
}
function reserve(c:C){
  const v:Record<string,number>={桃:10,酒:7,无懈可击:8,闪:7,无中生有:8,顺手牵羊:6,过河拆桥:5,火杀:4,雷杀:4,杀:3};
  return v[c.name]??2;
}
function project(x:Ctx,p:P,cards:C[],first:C|undefined,actualTarget:boolean,extract?:Set<string>):Route[]{
  // Each trace has one focal victim. The stochastic branches contain expected
  // damage, defense expenditure and the option to stop or play another card.
  const foe=x.threat[p.seat], routes:Route[]=[];
  const weaponOK=has(x.m,'咆哮'), loose=has(x.m,'奇才');
  const chainOther=x.living.some(q=>q!==p&&q.chained);
  const aoeCache=new Map<number,number>();
  const maxDepth=cards.length>6?2:3;
  function next(s:State,k:number,depth:number):number{
    if(depth>=maxDepth||s.hp<=0)return 0;
    let best=0;
    for(let j=0;j<cards.length;j++)if(!(k&(1<<j))){
      const v=step(s,k,j,depth);
      if(v>best)best=v;
    }
    return .77*best;
  }
  function step(s:State,k:number,j:number,depth:number){
    const c=cards[j], name=c.name, top=depth===0;
    const fixed=top&&actualTarget;
    const used=k|(1<<j), later=(t:State)=>next(t,used,depth+1);
    const push=(v:number,zone?:string)=>{
      if(top)routes.push({id:key(c),seat:p.seat,score:v,zone});
      return v;
    };
    if(foe<=.02&&!strip(name)&&!aoe(name))return NEG;
    if(!fixed&&has(p,'帷幕')&&black(c)&&['延时','锦囊'].includes(type(name))&&!aoe(name))return NEG;
    if(name==='酒'){
      if(s.drunk||!cards.some((d,i)=>!(used&(1<<i))&&slash(d.name)))return NEG;
      return push(later({...s,drunk:true})-(x.low?.61:.32));
    }
    if(type(name)==='武器'||type(name)==='-1马'){
      const weapon=type(name)==='武器';
      if(weapon&&(s.weap===name||s.weap!==x.weapon)||!weapon&&s.minus)return NEG;
      return push(later({...s,...(weapon?{weap:name}:{minus:true})})+(weapon&&s.weap?-.20:.25));
    }
    if(name==='铁索连环'){
      if(s.chain||!chainOther||has(p,'谦节'))return NEG;
      return push(later({...s,chain:true})-.24);
    }
    if(aoe(name)){
      if(!aoeCache.has(c.id))aoeCache.set(c.id,area(x,c));
      const v=aoeCache.get(c.id)!;
      if(v<0)return push(v);
      // A public AOE can strip a dodge before a later Slash.
      return push(v+later({...s,h:Math.max(0,s.h-(s.h>0&&s.armor!=='藤甲'?1:0))}));
    }
    if(delayed(name)){
      if(!fixed&&(p.judge.some(q=>q.name===name)||name==='乐不思蜀'&&has(p,'谦逊')&&p.hero!=='界陆逊'||
        name==='兵粮寸断'&&!loose&&dist(x,p,s)>(has(x.m,'断粮')?2:1)))return NEG;
      if(cards.some((v,i)=>v.name===name&&(k&(1<<i))))return NEG;
      const bad=p.flipped?.67:1;
      return push(bad*foe*(name==='乐不思蜀'?1.35+Math.min(4,s.h)*.14:1.24)+later(s)-.10);
    }
    if(strip(name)){
      const steal=name==='顺手牵羊';
      if(!fixed&&steal&&(!loose&&dist(x,p,s)>1||has(p,'谦逊')&&p.hero!=='界陆逊'))return NEG;
      let best=NEG,zone:string|undefined;
      const consider=(id:string,reward:number,state:State)=>{
        if(top&&extract&&!extract.has(id))return;
        const v=reward+later(state);
        if(v>best){best=v;zone=id;}
      };
      const bonus=steal?.35:0;
      if(foe>.02&&s.h)consider('hand',bonus+foe*(s.h===1?.85:.53),{...s,h:s.h-1});
      for(let i=0;i<p.equip.length;i++){
        if(s.removed&(1<<i))continue;
        const q=p.equip[i], kind=type(q.name);
        const heal=q.name==='白银狮子'&&s.hp<p.maxHp;
        if(foe<=.02&&!heal)continue;
        const benefit=kind==='防具'?(q.name==='藤甲'?.86:1.05):q.name==='诸葛连弩'?.98:kind==='+1马'?.76:.53;
        consider('visible:'+q.id,bonus+foe*(benefit-(heal?1.7:0)-(has(p,'枭姬')?1.3:0)),
          {...s,removed:s.removed|(1<<i),hp:s.hp+Number(heal),armor:kind==='防具'?'':s.armor,horse:s.horse&&kind!=='+1马'});
      }
      for(let i=0;i<p.judge.length;i++){
        const q=p.judge[i],bit=1<<(i+8);
        if(s.removed&bit||!delayed(q.name))continue;
        consider('visible:'+q.id,bonus-foe*(q.name==='乐不思蜀'?1.8:1.36),{...s,removed:s.removed|bit});
      }
      return push(best-.10,zone);
    }
    if(!s.h&&has(p,'空城')&&(name==='决斗'||slash(name)))return NEG;
    if(slash(name)){
      if(s.slashUsed&&!weaponOK&&s.weap!=='诸葛连弩')return NEG;
      if(!fixed&&dist(x,p,s)>(cardMeta[s.weap]?.range??1))return NEG;
      const pierce=s.weap==='青釭剑';
      if(!pierce&&(s.armor==='藤甲'&&name==='杀'||s.armor==='仁王盾'&&black(c)))return NEG;
      const dodgeP=dodge(x,p,s,pierce);
      const amount=1+Number(s.drunk&&!(has(p,'禁酒')&&p.hero==='界高顺'))+Number(s.weap==='古锭刀'&&!s.h);
      const strike=hit(x,p,s,name,amount,pierce);
      const after={...s,slashUsed:true,drunk:false};
      const pass=later({...after,hp:s.hp-strike.n,chain:s.chain&&!(elemental(name)&&strike.n)});
      const block=later({...after,h:Math.max(0,s.h-1)});
      return push((1-dodgeP)*(strike.value+pass)+dodgeP*(block+(s.h?.35*foe:0))-.16);
    }
    if(name==='决斗'){
      if(has(p,'无言')||has(x.m,'无言'))return NEG;
      const own=cards.filter((v,i)=>!(used&(1<<i))&&slash(v.name)).length;
      const times=Math.floor(own/(has(p,'无双')?2:1));
      const rate=has(p,'武圣')?.48:.25;
      let lose=atLeast(s.h,rate,has(x.m,'无双'));
      if(times)lose*=atLeast(Math.max(0,s.h-1),rate,has(x.m,'无双'))**times;
      const harm=hit(x,p,s,name,1),counter=impact(x,x.m,x.m.hp,1,x.hand.length);
      // Duel responses consume our last attacks. Do not count them twice.
      let bypass=used;
      cards.forEach((v,i)=>{if(slash(v.name))bypass|=1<<i;});
      const tail=next({...s,hp:s.hp-harm.n},bypass,depth+1);
      return push(.88*((1-lose)*(harm.value+tail)+lose*counter)-.12);
    }
    if(name==='火攻'){
      if(!s.h||has(p,'无言')||has(x.m,'无言'))return NEG;
      const harm=hit(x,p,s,name,1);
      const chance=Math.min(.9,.12+.23*x.suits)*Math.pow(.86,s.h-1);
      return push(.85*chance*(harm.value-.28)-.15);
    }
    return NEG;
  }
  const s=initial(x,p);
  for(let j=0;j<cards.length;j++)if(!first||first===cards[j])step(s,0,j,0);
  return routes;
}

function chainChoice(x:Ctx,d:D,base:string){
  const finish=d.options.find(o=>o.id==='confirm')??d.options.find(o=>o.id.startsWith('recast:'));
  // Link a pair only if we hold an elemental follow-up. Untie endangered allies.
  const elementalCards=x.hand.filter(c=>elemental(c.name));
  const possible=d.options.filter(o=>o.targetSeat!=null);
  let result=finish?.id??base, high=.3;
  for(const o of possible){
    const p=x.ps[o.targetSeat!];
    if(!p.alive||has(p,'谦节')||p.chained&&has(p,'结营'))continue;
    const w=x.threat[p.seat], s=initial(x,p);
    let score=-1;
    if(p.chained&&w<0){
      const others=x.living.some(q=>q!==p&&q.chained);
      score=-w*(others?1.3:.26);
    }else if(!p.chained&&w>.1&&elementalCards.length){
      const reach=elementalCards.some(c=>c.name==='火攻'?s.h&&x.suits:dist(x,p,s)<=(cardMeta[s.weap]?.range??1));
      const close=x.living.some(q=>q!==p&&x.threat[q.seat]>.1&&
        (q.chained||possible.some(t=>t.targetSeat===q.seat))&&dist(x,q,initial(x,q))<=(cardMeta[s.weap]?.range??1));
      const unsafe=x.living.some(q=>q!==p&&q.chained&&x.threat[q.seat]<-.4);
      if(!unsafe&&(reach||close))score=w*(reach?1.35:1)*(s.armor==='藤甲'?1.2:1);
    }
    if(score>high){high=score;result=o.id;}
  }
  return result;
}
function winner(rs:Route[]){
  let top:Route|undefined;
  for(const r of rs)if(!top||r.score>top.score)top=r;
  return top;
}
function plan(x:Ctx,d:D,base:string,used:ReadonlySet<string>){
  const valid=new Set(d.options.filter(o=>!used.has(o.id)&&!o.label.includes('作杀')&&
    !o.label.includes('当杀')&&!o.label.includes('龙怒')).map(o=>o.id));
  const prior=x.hand.find(c=>key(c)===base);
  // Do not displace a skill window, draw, healing or defensive equipment.
  if(!prior&&base!=='end'||prior&&(!planCard(prior.name)||!valid.has(base)))return base;
  const cards=x.hand.filter(c=>valid.has(key(c))&&planCard(c.name));
  if(!cards.length||cards.length>12)return base;
  // A rejected combat line should not suppress a known safe non-combat play.
  const fallback=()=>{
    const next=d.options.find(o=>valid.has(o.id)&&o.id!==base&&o.id.startsWith('recast:')&&
      x.hand.some(c=>o.id==='recast:'+c.id&&c.name==='铁索连环'));
    if(next)return next.id;
    const simple=x.hand.find(c=>valid.has(key(c))&&key(c)!==base&&
      (c.name==='无中生有'||(['防具','+1马'].includes(type(c.name))&&!equip(x.m,type(c.name)))));
    if(simple)return key(simple);
    if(prior?.name==='决斗'||prior?.name==='火攻'||slash(prior?.name??'')){
      // Their targeting window remains cancellable. The engine can then
      // offer utility skills that are outside our search vocabulary.
      if(d.options.some(o=>valid.has(o.id)&&o.id.startsWith('skill:')))return base;
    }
    return 'end';
  };
  if(!cards.some(c=>focused(c.name)||aoe(c.name))){
    if(prior?.name==='酒')return fallback();
    return base;
  }
  const routes=x.living.flatMap(p=>p===x.m?[]:project(x,p,cards,undefined,false));
  const best=winner(routes),original=winner(routes.filter(r=>r.id===base));
  const other=winner(routes.filter(r=>r.id!==base));
  if(prior?.name==='铁索连环'&&x.hand.some(c=>elemental(c.name))&&x.living.some(p=>p!==x.m&&x.threat[p.seat]>.28))return base;
  if(prior&&type(prior.name)==='武器'&&!x.weapon&&prior.name!=='诸葛连弩')return base;
  if(prior&&type(prior.name)==='-1马'&&!equip(x.m,'-1马'))return base;
  if(prior&&aoe(prior.name)&&area(x,prior)<-.15)return other&&other.score>.12?other.id:fallback();
  if(best&&best.score>.18&&best.score>(original?.score??0)+.08)return best.id;
  if(prior&&(!original||original.score<.025)){
    if(prior.name==='酒'||prior.name==='火攻'||prior.name==='决斗'||aoe(prior.name))return fallback();
    if(slash(prior.name)&&!original&&x.m.handCount<=x.m.hp)return fallback();
  }
  return base;
}
function targets(x:Ctx,d:D,base:string,used:ReadonlySet<string>,last?:number){
  const name=d.prompt.split('：')[0];
  if(name==='铁索连环')return chainChoice(x,d,base);
  if(!focused(name))return base;
  const match=(c:C)=>name==='杀'?slash(c.name):name===c.name;
  const choices=x.hand.filter(match);
  const card=last!=null?choices.find(c=>c.id===last):choices.length===1?choices[0]:undefined;
  // A conversion or a second possible Slash is ambiguous without the verified
  // preceding physical selection. Leave those situations to the base policy.
  if(!card||last==null&&name==='杀')return base;
  const confirm=d.options.find(o=>o.id==='confirm'), cancel=d.options.find(o=>o.id==='cancel');
  const legal=d.options.filter(o=>o.targetSeat!=null&&o.targetSeat!==x.m.seat);
  const rest=x.hand.filter(c=>c!==card&&planCard(c.name)&&!used.has(key(c))&&c.name!=='酒'&&!aoe(c.name)).slice(0,5);
  const cards=[card,...rest], routes:Route[]=[];
  for(const opt of legal){
    const p=x.ps[opt.targetSeat!];
    if(!p.alive)continue;
    const r=project(x,p,cards,card,true)[0];
    if(r)routes.push({...r,id:opt.id});
  }
  const best=winner(routes),old=routes.find(r=>r.id===base);
  if(best&&best.score>.02&&(old==null||best.score>old.score+.04))return best.id;
  if(!best||best.score<.005){
    // Never restart a disfavored play if an earlier target was already picked.
    if(confirm)return confirm.id;
    if(cancel&&(!old||old.score<=0))return cancel.id;
  }
  return base;
}
function extraction(x:Ctx,d:D,base:string,used:ReadonlySet<string>){
  const [name,question]=d.prompt.split('：');
  const p=x.ps.find(p=>question==='选择'+p.name+'的一张牌');
  if(!p||!p.alive||p===x.m)return base;
  const pseudo={name,id:-1,suit:'红桃',rank:1} as C;
  const rest=x.hand.filter(c=>planCard(c.name)&&!used.has(key(c))&&!aoe(c.name)).slice(0,5);
  const r=project(x,p,[pseudo,...rest],pseudo,true,new Set(d.options.map(o=>o.id)))[0];
  return r?.zone??base;
}
export function searchChoice(b:B,d:D,base:string,rel:number[],lastCard?:number,used:ReadonlySet<string>=new Set()):string {
  if(d.options.length<2||b.phase==='选将'||b.active!==d.seat||b.players.length!==8||!b.players[d.seat]?.hand)return base;
  const play=d.prompt==='出牌阶段 · 选择牌或技能'&&d.options.some(o=>o.id==='end');
  const target=/^(?:杀|决斗|火攻|顺手牵羊|过河拆桥|乐不思蜀|兵粮寸断|铁索连环)：选择(?:额外)?目标$/.test(d.prompt);
  const extract=/^(?:顺手牵羊|过河拆桥)：选择.+的一张牌$/.test(d.prompt);
  const burn=d.prompt.startsWith('火攻 · 可弃置');
  if(!play&&!target&&!extract&&!burn)return base;
  const x=setup(b,d,rel,used);
  if(x.lord<0||!x.m.alive||rel.length!==8)return base;
  let choice=base;
  if(play)choice=plan(x,d,base,used);
  else if(target)choice=targets(x,d,base,used,lastCard);
  else if(extract)choice=extraction(x,d,base,used);
  else if(burn){
    const target=b.resolution?.currentTarget;
    const opts=x.hand.filter(c=>d.options.some(o=>o.id===key(c))).sort((a,b)=>reserve(a)-reserve(b));
    if(target!=null&&opts.length){
      const p=x.ps[target], value=hit(x,p,initial(x,p),'火攻',1).value;
      const c=opts[0], cost=reserve(c)*(x.low?.27:.15);
      choice=value>cost?key(c):'pass';
    }
  }
  return d.options.some(o=>o.id===choice)&&!(play&&used.has(choice))?choice:base;
}

