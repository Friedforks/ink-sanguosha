/** Derived from frozen v6-roster.ts with py/v8_make_core.py */
import { cardMeta, heroesForRuleset } from '../../game/catalog';
import { getDecision, view, type Game } from '../../game/engine';
import type { DecisionView, DecisionOption as Option } from '../../game/skill-ui';

type Board = ReturnType<typeof view>;
type Player = Board['players'][number];
type Card = NonNullable<Player['hand']>[number];
type Memory = {
  round: number; active: number; used: Set<string>; card?: Card;
  counts: Map<string, number>; decision?: string; answer?: string;
};
// Keys never pass from one seat to another. Memory survives reactive windows.
const history = new WeakMap<Game, Map<number,Memory>>();
const heroes = new Map(heroesForRuleset('all').map(h => [h.name,h]));
const skills = (name:string) => heroes.get(name)?.skills.map(s=>s.name) ?? [];
const isSlash = (s:string) => /^(火|雷)?杀$/.test(s);
const has = (p:Player,name:string) => p.equip.some(c=>c.name===name);
const off = (o:Option) => /^(pass|cancel|end|done|confirm|keep)$/.test(o.id);
const value:Record<string,number> = {桃:100,无懈可击:89,无中生有:87,闪:81,酒:75,顺手牵羊:76,过河拆桥:71,乐不思蜀:74,兵粮寸断:65,决斗:57,火杀:54,雷杀:52,杀:49,铁索连环:47,闪电:9};
function keep(name:string){
  return value[name] ?? (cardMeta[name]?.type==='防具'?70:44);
}
function best(opts:Option[],score:(o:Option)=>number):Option{
  let choice=opts[0],high=-Infinity;
  for(const o of opts){
    const x=score(o);
    if(x>high){choice=o;high=x;}
  }
  return choice;
}

function draft(hero:string,role:string,lord:Player|undefined){
  const h=heroes.get(hero),set=new Set(skills(hero));
  const bonus=(...names:string[])=>names.reduce((s,k)=>s+Number(set.has(k)),0);
  let score=(h?.hp??3)*2+bonus('制衡','英姿','闭月','进趋','缔盟','窃听','突袭','龙魂')*5;
  score+=bonus('归心','急救','破军','奸雄','遗计','潜袭','铁骑','诛害','绝境','涉猎','攻心')*4;
  if(role==='主公') score+=bonus('护驾','救援','激将')*6+bonus('奸雄','归心','放逐','仁德')*7;
  if(role==='忠臣'){
    score+=bonus('急救','青囊','慷忾','节命','仁德','鬼道','鬼才','倾国','补益')*6;
    if(lord?.faction===h?.faction&&lord&&skills(lord.hero).some(k=>['护驾','激将','救援'].includes(k)))score+=5;
  }
  if(role==='反贼') score+=bonus('破军','铁骑','完杀','烈弓','咆哮','无双','马术','苦肉','诈降','双雄')*6;
  if(role==='内奸') score+=bonus('浴火','龙魂','不屈','制衡','洛神','武圣','潜心','涅槃','奸雄')*5;
  return score+Number(hero.startsWith('界'));
}

// Estimate support for the court from directed public interactions. The three
// mass constraints use original public quotas minus the exposed roles. This is
// deterministic matrix scaling of a heuristic score, not the learned graph.
export function affinity(b:Board,seat:number,lord:number,posterior?:number[][]){
  const ps=b.players,n=ps.length,me=ps[seat],court=(r?:string)=>r==='主公'||r==='忠臣';
  const unknown=ps.filter(p=>!p.role);
  const quota=['忠臣','反贼','内奸'].map(r=>
    Number((b.roleCounts as Record<string,number>)[r]??0)-ps.filter(p=>p.role===r).length);
  const support:number[]=ps.map(p=>court(p.role)?1:p.role==='反贼'?-1:0);
  const links=new Float32Array(n*n);
  for(const e of b.events.slice(-96)){
    const i=e.from,j=e.to??(e.targets?.length===1?e.targets[0]:undefined);
    if(i==null||j==null||i===j||!ps[i]||!ps[j]||e.chainOrigin!=null)continue;
    let w=0;
    if(e.type==='heal')w=1.7;
    if(e.type==='damage')w=/^(南蛮入侵|万箭齐发)$/.test(e.label)?-.16:-.85;
    if(e.type==='card'&&e.stage==='start'&&/^(杀|雷杀|火杀|决斗|乐不思蜀|兵粮寸断|火攻|顺手牵羊|过河拆桥)$/.test(e.label))w=-1.15;
    if(e.type==='skill'&&/^(遗计|仁德|青囊|护驾|激将|节命|急救|慷忾)$/.test(e.label))w=.65;
    if(w)links[n*i+j]+=w;
  }
  for(let round=0;round<2;round++){
    const old=support.slice();
    for(const p of unknown){
      let raw=0;
      for(let j=0;j<n;j++){
        raw+=old[j]*(links[p.seat*n+j]*(j===lord?1.6:.65)+links[j*n+p.seat]*.27);
      }
      support[p.seat]=Math.tanh(raw);
    }
  }
  const mass=unknown.map(p=>{
    const x=2.25*support[p.seat];
    return [Math.exp(x),Math.exp(-x),1];
  });
  for(let k=0;k<6;k++){
    for(let j=0;j<3;j++){
      const scale=quota[j]/Math.max(1e-12,mass.reduce((x,a)=>x+a[j],0));
      for(const a of mass)a[j]*=scale;
    }
    for(const a of mass){const z=a[0]+a[1]+a[2];for(let j=0;j<3;j++)a[j]/=z;}
  }
  if(posterior)unknown.forEach((p,i)=>posterior[p.seat]=[0,...mass[i]])
  const rel=Array<number>(n).fill(0);
  const last=ps.filter(p=>p.alive).length===2;
  rel[lord]=me.role==='反贼'||(me.role==='内奸'&&last)?-1:1;
  rel[seat]=1;
  for(let k=0;k<unknown.length;k++){
    const [l,r,t]=mass[k];
    rel[unknown[k].seat]=court(me.role)?l-r-.42*t:me.role==='反贼'?r-l-.32*t:
      -(quota[1]>=quota[0]?r+.1*l:l+.1*r);
  }
  return rel;
}

function decide(b:Board,d:DecisionView,mem:Memory,rel:number[]):Option{
  const {options:o,seat,prompt}=d,ps=b.players,me=ps[seat],lord=ps.findIndex(p=>p.role==='主公');
  const role=me.role!;
  if(o[0].id.startsWith('hero:'))return best(o,x=>draft(x.id.slice(5),role,ps[lord]));
  if(o[0].id.startsWith('faction:'))return o.find(x=>x.id==='faction:'+ps[lord]?.faction)??o[0];
  if(lord<0||!b.roleCounts)throw Error('Roster opponent requires a public Lord and identity quotas');
  const hand=me.hand??[],mine=(x:Option)=>hand.find(c=>x.id.endsWith(':'+c.id));
  const end=o.find(x=>x.id==='end'),skip=o.find(off),opts=o.filter(x=>!off(x));
  const cheapest=()=>best(opts,x=>-keep(mine(x)?.name??''));
  const resolution=b.resolution?.phase==='resolving'?b.resolution:null;
  const target=resolution?.currentTarget;
  const sig=signature(b,[prompt,...o.map(x=>x.id)].join('|'));
  const repeats=(mem.counts.get(sig)??0)+1;
  mem.counts.set(sig,repeats);
  if(!opts.length||repeats>3&&skip)return end??skip??o[0];
  if(/手牌上限|弃牌阶段/.test(prompt))return cheapest();
  if(/拼点/.test(prompt)&&!skip)return best(opts,x=>mine(x)?.rank??0);
  if(o[0].id.startsWith('pick:'))return best(opts,x=>keep(x.label.split('（')[0]));
  const protect=rel[lord]>0;
  const urgent=protect&&ps[lord].hp<=1;
  const nextLord=role==='反贼'||!protect;
  if(prompt.startsWith('是否救 ')&&skip){
    const who=ps.find(p=>p.alive&&p.hp<=0&&prompt.startsWith('是否救 '+p.name+'（'));
    if(!who)return skip;
    if(who.seat===seat)return opts.find(x=>x.label.includes('酒'))??cheapest();
    if(who.seat===lord)return protect?cheapest():skip;
    if(urgent&&hand.filter(c=>c.name==='桃').length<=1)return skip;
    return rel[who.seat]>.35?cheapest():skip;
  }
  if(/^是否无懈/.test(prompt)&&skip){
    if(target==null||!resolution)return skip;
    const name=resolution.name,benefit=/^(无中生有|桃园结义|五谷丰登)$/.test(name);
    const reversed=(resolution.counter?.depth??0)%2===1;
    const pending=resolution.targets.some(t=>t.seat===lord&&t.state==='pending');
    if(urgent&&pending&&target!==lord&&!benefit)return skip;
    if(name==='五谷丰登'&&target!==lord)return skip;
    const desirability=rel[target]*(benefit?1:-1)*(reversed?-1:1);
    return desirability<-.38?cheapest():skip;
  }
  if(/^(是否为 ).*(护驾|激将)/.test(prompt)&&skip){
    const who=ps.find(p=>prompt.startsWith('是否为 '+p.name+' 的'));
    return who&&rel[who.seat]>.35?cheapest():skip;
  }
  if(/^(响应|请打出|决斗：向)/.test(prompt)&&skip)return cheapest();

  if(end){
    mem.card=undefined;
    const attack=hand.some(c=>isSlash(c.name)),ally=ps.some(p=>p.alive&&p.seat!==seat&&rel[p.seat]>.2);
    const net=(heal:boolean)=>ps.reduce((v,p)=>{
      if(!p.alive||(heal?p.hp>=p.maxHp:p.seat===seat||has(p,'藤甲')))return v;
      return v+rel[p.seat]*(p.hp===1?2:1)*(heal?1:-1);
    },0);
    const pick=best(o,x=>{
      if(x===end)return 0;
      if(mem.used.has(x.id))return -100;
      const c=mine(x),s=c?.name??'';
      if(!x.id.startsWith('card:')||!c){
        if(/苦肉|强袭/.test(x.label))return me.hp>2?47:-10;
        if(/青囊|结姻|明策|仁德|直谏/.test(x.label))return ally?61:-10;
        if(/激将/.test(x.label))return attack?30:45;
        if(/乱武|乱击|业炎/.test(x.label)&&urgent)return -10;
        return /制衡|攻心|缔盟|反间|离间|突袭|国色/.test(x.label)?68:41;
      }
      const type=cardMeta[s]?.type;
      if(s==='无中生有')return 110;
      if(s==='桃')return urgent&&lord!==seat&&me.hp>1&&hand.filter(c=>c.name==='桃').length<2?-1:90;
      if(s==='桃园结义')return net(true)>.1?88:-1;
      if(s==='南蛮入侵'||s==='万箭齐发'){
        if(urgent&&!has(ps[lord],'藤甲'))return -10;
        return net(false)>0||nextLord?72:-1;
      }
      if(s==='酒')return attack?81:-2;
      if(s==='五谷丰登')return 35;
      if(s==='闪电')return -5;
      if(s==='铁索连环')return 42;
      if(s==='火攻')return hand.length>1?65:-1;
      if(isSlash(s))return 70+(s==='杀'?0:1);
      if(type==='武器'||type==='防具'||type?.endsWith('马')){
        const equipped=me.equip.find(y=>cardMeta[y.name]?.type===type);
        if(!equipped)return 94;
        if(type==='武器'&&s==='诸葛连弩'&&hand.filter(z=>isSlash(z.name)).length>1)return 84;
        if(equipped.name==='白银狮子'&&me.hp<me.maxHp)return 96;
        return -4;
      }
      return /顺手牵羊|过河拆桥|乐不思蜀|兵粮寸断/.test(s)?86:60;
    });
    if(pick!==end){
      
      if(pick.id.startsWith('card:'))mem.card=mine(pick);
    }
    return pick;
  }

  const targets=o.filter(x=>x.targetSeat!=null);
  if(targets.length){
    const help=/仁德|遗计|节命|明策|好施|补益|青囊|结姻|直谏|涯角|举荐|颂威|慷忾|援护|给牌/.test(prompt);
    const slash=prompt.startsWith('杀：')&&mem.card&&isSlash(mem.card.name)&&hand.some(c=>c.id===mem.card!.id)?mem.card:undefined;
    const elemental=slash&&slash.name!=='杀'||prompt.includes('火攻');
    const recast=o.find(x=>x.label.includes('重铸'));
    if(recast&&!hand.some(c=>/^(雷杀|火杀|火攻)$/.test(c.name)))return recast;
    const score=(x:Option)=>{
      const i=x.targetSeat!,p=ps[i],r=rel[i];
      if(help){
        if(!p.handCount&&skills(p.hero).includes('空城')&&!/青囊|结姻/.test(prompt))return -50;
        return 28*r+(p.hp<=1?4:0)+Number(i===lord)*6+(p.handCount<2?2:0);
      }
      if(i===seat||i===lord&&protect)return -100;
      if(slash&&!has(me,'青釭剑')&&(slash.name==='杀'&&has(p,'藤甲')||
         ['黑桃','梅花'].includes(slash.suit)&&has(p,'仁王盾')))return -90;
      if(elemental&&p.chained&&urgent&&ps[lord].chained)return -95;
      if(prompt.includes('铁索连环')&&p.chained)return 15*r;
      const feed=skills(p.hero).some(s=>['归心','节命','遗计','奸雄','反馈'].includes(s))&&p.hp>1;
      return -30*r+(i===lord&&nextLord?60:0)+(p.hp===1?6:0)+(p.handCount===0?4:0)-(feed?6:0);
    };
    const selected=best(targets,score);
    return skip&&score(selected)<0?skip:selected;
  }
  if(o.some(x=>x.id.startsWith('visible:'))){
    return best(opts,x=>x.id==='hand'?53:cardMeta[x.label.split('（')[0]]?.type==='延时'?-10:66);
  }
  const invoke=opts.find(x=>x.id==='invoke');
  if(invoke&&skip){
    if(/裸衣/.test(prompt)&&!hand.some(c=>isSlash(c.name)||c.name==='决斗'))return skip;
    if(/苦肉/.test(prompt)&&me.hp<=2)return skip;
    if(/破军|铁骑|烈弓|麒麟弓/.test(prompt)&&target!=null&&rel[target]>.3)return skip;
    return invoke;
  }
  if(/弃|制衡|选牌|选择使用的牌|选择第.+张手牌/.test(prompt)){
    const done=o.find(x=>x.id==='done');
    if(done&&keep(mine(cheapest())?.name??'')>=75)return done;
    return cheapest();
  }
  return o.find(x=>x.id==='done'||x.id==='confirm'||x.id==='keep')??opts[0];
}

export type V8Context={b:Board,d:DecisionView,base:string,rel:number[],used:ReadonlySet<string>,lastCard?:number,repeats:number};
export type Transform=(ctx:V8Context)=>string;
export type Infer=(b:Board,seat:number,prior:number[])=>number[];
export function chooseAdapted(g:Game,change:Transform,infer?:Infer,projected?:{b:Board,d:DecisionView,prior:number[]}):string{
  const d=projected?.d??getDecision(g);
  if(!d?.options.length)throw Error('No legal decision');
  if(d.options.length===1)return d.options[0].id;
  const b=projected?.b??view(g,d.seat,false);
  if(!b.roleCounts||b.winner)throw Error('Roster opponent supports active identity games only');
  let seats=history.get(g);
  if(!seats){seats=new Map();history.set(g,seats);}
  let mem=seats.get(d.seat);
  if(!mem||mem.round!==b.round||mem.active!==b.active){
    mem={round:b.round,active:b.active,counts:new Map(),used:new Set()};
    seats.set(d.seat,mem);
  }
  if(mem.decision===d.id&&mem.answer)return mem.answer;
  const lord=b.players.findIndex(p=>p.role==='主公');
  const prior=projected?.prior??affinity(b,d.seat,lord);
  const rel=infer?infer(b,d.seat,prior):prior;
  if(rel.length!==b.players.length||!rel.every(Number.isFinite))throw Error('invalid relationships');
  const base=decide(b,d,mem,rel).id;
  const play=d.options.some(o=>o.id==='end');
  const sig=signature(b,[d.prompt,...d.options.map(o=>o.id)].join('|'));
  const repeats=mem.counts.get(sig)??1;
  let answer=repeats>3?base:change({b,d,base,rel,used:mem.used,lastCard:play?undefined:mem.card?.id,repeats});
  if(!d.options.some(o=>o.id===answer))throw Error('Unknown choice '+answer+' for '+d.prompt);
  if(play){
    if(mem.used.has(answer)&&answer!==base)answer=base;
    if(answer!=='end')mem.used.add(answer);
    mem.card=answer.startsWith('card:')?b.players[d.seat].hand?.find(c=>answer==='card:'+c.id):undefined;
  }
  mem.decision=d.id;mem.answer=answer;
  return answer;
}


// Prompts may contain player display names. Tokenize them by seat when
// recording the current turn's repeat counts. No names are persisted.
function signature(b:Board,text:string){
  const names=b.players.map(p=>p.name)
  let out=''
  for(let j=0;j<text.length;){
    const s=names.findIndex(name=>name.length>0 && text.startsWith(name,j))
    if(s>=0){out+='\x1f'+s;j+=names[s].length}
    else {const ch=text[j++];out+=ch==='\x1f'?ch+ch:ch}
  }
  return out
}
export type MenuMemory=Omit<Memory,'counts'|'used'|'card'>&{counts:[string,number][],used:string[],cardId?:number}
export function resume(g:Game,s:number,v?:MenuMemory){
  const seats=new Map<number,Memory>()
  if(v){
    const {counts,used,cardId,...data}=v
    seats.set(s,{...data,counts:new Map(counts),used:new Set(used),card:cardId==null?undefined:g.cards[cardId]})
  }
  history.set(g,seats)
}
export function pause(g:Game,s:number):MenuMemory|undefined{
  const m=history.get(g)?.get(s)
  if(!m)return
  const {counts,used,card,...data}=m
  return {...data,counts:[...counts],used:[...used],cardId:card?.id}
}
