import weightData from './weights/v10/risk/weights.json';
import type {V8Context} from './v8-core';
import {skill,slash,equip,vector} from './v10-risk-features';
import {cardMeta} from '../../game/catalog';
type Key='response'|'incoming';
type Layer={w:number[][],b:number[]};
const data=weightData as Record<Key,Layer[]>;
export function predict(key:Key,x:number[]){
  for(const {w,b} of data[key]){
    if(x.length!==w[0].length)throw Error('Bad risk features');
    const z=b.slice();
    for(let i=0;i<w.length;i++){
      const t=w[i];let a=b[i];
      for(let j=0;j<x.length;j++)a+=x[j]*t[j];
      z[i]=a;
    }
    if(w.length<=9)return z.map(v=>1/(1+Math.exp(-v)));
    x=z.map(v=>Math.max(0,v));
  }
  throw Error(key);
}
export function response(b:V8Context['b'],s:number,j:number,rel:number[]){
  const p=b.players[j];
  if(!p.handCount)return [0,0,0,0,0,0];
  const z=predict('response',vector(b,s,j,rel));
  for(const k of [1,3])z[k]=p.handCount===1?0:Math.min(z[k],z[k-1]);
  return z;
}
type P=V8Context['b']['players'][number];
type C=NonNullable<P['hand']>[number];
const red=(c:C)=>c.suit==='红桃'||c.suit==='方块';
// Equivalent inventories can accumulate roundoff in different orders across
// runtimes. Keep the first legal option on ties, well below the .045 bonus.
const STOCK_TIE_EPSILON=1e-12;
/** Stochastic inventory allocation. Separate single-use resources from flexible skill cards;
 * each card can occupy at most one response slot. Recompute at each discard. */
export function stock(c:V8Context,current:string){
  const {b,d,rel}=c;
  if(!/^手牌上限/.test(d.prompt))return current;
  const m=b.players[d.seat],cards=m.hand??[];
  if(cards.length<2||cards.length>18||m.hp<=0)return current;
  const o=d.options.filter(a=>a.id.startsWith('card:'));
  if(o.length<2)return current;
  const [d1,d2,d3,k1,k2,harm,hp1,hp2,death]=predict('incoming',vector(b,d.seat,d.seat,rel));
  const lord=b.players.find(p=>p.role==='主公')!;
  const emergency=rel[lord.seat]>.2&&lord.hp<=2&&lord!==m;
  const burst=equip(m,'武器')==='诸葛连弩'||skill(m,'咆哮');
  const armor=equip(m,'防具');
  const crisis=1+death+Number(m.hp===1)*.33;
  const safety=armor==='八卦阵'||skill(m,'八阵')&&!armor?.63:armor==='仁王盾'||armor==='藤甲'?.87:1;
  const block=[(1.28*d1+.22)*crisis*safety,(1.17*d2+.05)*crisis*safety,d3*crisis*safety];
  const fight=[.49+.86*k1*crisis,.19+.74*k2*crisis,burst?.53:.10];
  const save=[.84+crisis*hp1+Number(emergency)*1.7,.37+hp2*crisis+.65*Number(emergency),.27];
  const negate=[.60+harm*.98+.52*Number(emergency),.35+harm*.42,.15];
  const stock=[block,fight,save,negate];
  const slots=cards.map(q=>{
    const n=q.name,choices:number[]=[];
    if(n==='闪'||slash(n)&&skill(m,'龙胆')||!red(q)&&skill(m,'倾国')||q.suit==='梅花'&&skill(m,'龙魂'))choices.push(0);
    if(slash(n)||n==='闪'&&skill(m,'龙胆')||red(q)&&skill(m,'武圣')||q.suit==='方块'&&skill(m,'龙魂'))choices.push(1);
    if(n==='桃'||red(q)&&skill(m,'急救')||q.suit==='红桃'&&skill(m,'龙魂'))choices.push(2);
    if(n==='无懈可击'||!red(q)&&skill(m,'看破')||q.suit==='黑桃'&&skill(m,'龙魂'))choices.push(3);
    return choices;
  });
  const base=cards.map(q=>{
    const n=q.name;
    if(n==='酒')return .38+death*1.55+Number(m.hp<=1)*.60;
    if(n==='桃')return .56;
    if(n==='无中生有'||n==='乐不思蜀')return .85;
    if(n==='过河拆桥'||n==='顺手牵羊')return .59;
    if(n==='火杀'||n==='雷杀')return .07;
    if(n==='决斗'||n==='兵粮寸断'||n==='诸葛连弩')return .34;
    if(n==='闪电')return -.25;
    if(slots[cards.indexOf(q)].length)return .01;
    if(cardMeta[n]?.type==='防具'&&!armor)return .38;
    return .08;
  });
  function value(drop:number){
    // Four 2-bit counters index remaining demand. Compact dynamic program over consumed cards.
    let cur=new Map<number,number>([[0,0]]);
    for(let j=0;j<cards.length;j++){
      if(drop===j)continue;
      const next=new Map<number,number>();
      for(const [mask,v] of cur){
        next.set(mask,Math.max(next.get(mask)??-1e6,v+base[j]));
        for(const k of slots[j]){
          const used=mask>>(2*k)&3;
          if(used>=3)continue;
          const i=mask+(1<<(2*k));
          const q=cards[j];
          const premium=(q.name==='桃'?.18:slash(q.name)&&q.name!=='杀'?.08:0)+Number(slots[j].length>1)*.09;
          next.set(i,Math.max(next.get(i)??-1e6,v+stock[k][used]+premium));
        }
      }
      cur=next;
    }
    return Math.max(...cur.values());
  }
  let best=current,high=-Infinity;
  for(const a of o){
    const i=cards.findIndex(q=>a.id==='card:'+q.id);
    if(i<0)continue;
    const v=value(i)+(a.id===current?.045:0);
    if(v>high+STOCK_TIE_EPSILON){high=v;best=a.id;}
  }
  return best;
}
