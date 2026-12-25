import { ringOffset } from '../../game/seat-order'
/**
 * Each public objective has two feasible implementations: keep V10 or execute
 * the proposed redirection. No actor map, team messages or simulator access.
 */
import type {V8Context} from './v8-core';
import {distance,equip,skill,slash,type Person as P} from './v10-risk-features';
import {response} from './v10-risk';
import {cardMeta} from '../../game/catalog';
export const kinds=['hesitate','finish','decoy','screen','reach','relief','sweep','interrupt'] as const;
type K=typeof kinds[number];
export type Choice={id:string,kind:K,z:number[]};
const target=/^(杀|火攻|决斗|兵粮寸断|乐不思蜀|顺手牵羊|过河拆桥)：选择目标$/;
const hit=/^(杀|雷杀|火杀|决斗|火攻|乐不思蜀|兵粮寸断|过河拆桥|顺手牵羊)$/;
const strip=(n:string)=>n==='顺手牵羊'||n==='过河拆桥';
const aoe=(n:string)=>n==='南蛮入侵'||n==='万箭齐发';
const armor=(p:P)=>equip(p,'防具');
const reaches=(live:P[],m:P,p:P)=>p!==m&&distance(live,m,p)<=(cardMeta[equip(m,'武器')]?.range??1);
const feed=(p:P)=>skill(p,'归心')?2:Number(['奸雄','遗计','放逐','反馈','节命','刚烈'].some(s=>skill(p,s)));
const hazard=(p:P)=>skill(p,'急救')||skill(p,'青囊')||skill(p,'结姻')||skill(p,'仁德')||skill(p,'明策');
const delay=(p:P)=>p.judge.find(q=>q.name==='乐不思蜀')??p.judge.find(q=>q.name==='兵粮寸断');
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const quant=(v:number)=>Math.round(1000*clamp(v))/1000;
export function propose(c:V8Context,base:string):Choice|undefined{
 const {b,d,rel}=c,{seat:s,options:o,prompt:q}=d,ps=b.players,m=ps[s];
 if(m.role!=='反贼'||!m.alive||!m.hand||b.phase==='选将'||b.winner)return;
 const counter=q.startsWith('是否无懈');
 if(!counter&&s!==b.active)return;
 const hand=m.hand,play=q==='出牌阶段 · 选择牌或技能',attack=target.test(q);
 const extract=/^(顺手牵羊|过河拆桥)：选择.+的一张牌$/.test(q);
 if(!counter&&!play&&!attack&&!extract)return;
 const lord=ps.find(p=>p.role==='主公');
 if(!lord||!lord.alive)return;
 const ident=(id:string)=>o.find(v=>v.id===id);
 const old=ident(base),oldCard=hand.find(h=>base==='card:'+h.id),name=q.split('：')[0];
 const live=ps.filter(p=>p.alive),other=live.filter(p=>p!==m&&p!==lord);
 const order=(p:P)=>ringOffset(p.seat,s,8,b.tableOrder);
 const prior=(p:P)=>p===m?1:p===lord?0:clamp(.39+.69*rel[p.seat]);
 const known=other.filter(p=>rel[p.seat]>.22);
 let arriving=0,cover=0,near=0;
 for(const p of other){
  const a=prior(p);
  const can=reaches(live,p,lord);
  if(!p.flipped&&order(p)<order(lord)&&!delay(p)){
   arriving+=a*(can?.83:.15)*(.74+.1*Math.min(4,p.handCount));
   near+=a*Number(can);
  }
  if(p.handCount){
   const kingSkill=(skill(lord,'护驾')&&p.faction==='魏')||(skill(lord,'救援')&&p.faction==='吴');
   cover+=(1-a)*(.15+.52*Number(kingSkill)+.55*Number(hazard(p)));
  }
 }
 const directed=Array(8).fill(0),pressure=Array(8).fill(0),guard=Array(8).fill(0);
 let spent=0,marked=0;
 for(const e of b.events.slice(-84)){
  if(e.to===lord.seat&&e.type==='draw')spent=0;
  if(e.from==null||!ps[e.from])continue;
  if(e.from===lord.seat&&e.stage==='response'&&e.label==='闪')spent++;
  const targets=e.targets?.length?e.targets:e.to!=null?[e.to]:[];
  for(const j of targets){
   if(j===e.from||!ps[j])continue;
   if(e.type==='card'&&e.stage==='start'&&hit.test(e.label)){
     const a=prior(ps[e.from]);
     if(j===lord.seat){directed[e.from]++;marked++;}
     if(e.from!==s)pressure[j]+=a;
     if(e.from===lord.seat)directed[j]+=.45;
     if(e.from!==lord.seat&&j!==lord.seat)guard[e.from]+=.55*prior(ps[j]);
   }
   if(j===lord.seat&&(e.type==='heal'||e.stage==='counter'&&e.counterDepth==null||
     e.type==='skill'&&/^(护驾|救援|天香|仁德|急救)$/.test(e.label)))guard[e.from]+=1.5;
  }
 }
 const focus=(p:P)=>pressure[p.seat],help=(p:P)=>guard[p.seat]-directed[p.seat];
 const life=lord.hp,can=reaches(live,m,lord),king=lord.seat;
 function offer(kind:K,id:string|undefined,p:P=lord!,signal=0):Choice|undefined{
   if(!id||id===base||!ident(id)||play&&c.used.has(id))return;
   const resp=response(b,s,king,rel);
   const behind=prior(p),late=Number(live.length<=5);
   // Shared features are compact and bounded. No seat numbers or hero IDs.
   const x=[arriving/2,cover/2,near/2,marked/4,spent/2,resp[0],resp[4],
    +!!armor(lord!),+(!!equip(lord!,'+1马')),feed(lord!)/2,Number(life<=2),late,+(b.round===1),
    +(lord!.handCount<2),+can,+(m.hp<=2),focus(p)/2,(help(p)+1)/3,behind,+(p.hp<=2),
    Number(hazard(p)),signal,+(p===lord),+(p.handCount===0)];
   const z=[...kinds.map(t=>+(t===kind)),...x.map(v=>.45*(2*quant(v)-1))];
   return {id,kind,z};
 }
 if(counter){
  const r=b.resolution;
  if(!r||!ident('pass')||r.currentTarget==null)return;
  const t=ps[r.currentTarget],trick=r.name;
  const beneficial=/^(无中生有|桃园结义|五谷丰登)$/.test(trick);
  const harmful=hit.test(trick)||aoe(trick);
  const protect=(r.counter?.depth??0)%2===0;
  if(!beneficial&&!harmful)return;
  const proLord=beneficial===protect;
  const spend=o.find(a=>a.id!=='pass'&&a.id!=='cancel');
  if(t===lord&&proLord&&base==='pass')return offer('interrupt',spend?.id,lord,Number(harmful));
  if(t!==lord&&base!=='pass'&&t!==m&&t.hp>1&&(Math.abs(rel[t.seat])<.64||aoe(trick))&&life<=3)
   return offer('interrupt','pass',t,0);
  return;
 }
 if(extract){
  const p=ps.find(t=>q.endsWith('选择'+t.name+'的一张牌'));
  if(!p)return;
  if(p!==lord&&rel[p.seat]>.25&&delay(p))return offer('relief','visible:'+delay(p)!.id,p,1);
  if(p!==lord)return;
  const horse=p.equip.find(t=>cardMeta[t.name]?.type==='+1马');
  if(horse){
   const extra=other.reduce((v,x)=>v+prior(x)*Number(distance(live,x,p)===(cardMeta[equip(x,'武器')]?.range??1)+1),0);
   if(extra>.36)return offer('reach','visible:'+horse.id,p,extra/2);
  }
  if(p.handCount===1&&ident('hand')&&!skill(p,'空城'))return offer('reach','hand',p,0);
  return;
 }
 if(play){
  if(oldCard&&aoe(oldCard.name)&&ident('end')){
    const risk=known.reduce((v,t)=>v+(t.hp===1?1.5:.4)*prior(t),0);
    if(risk>.68||armor(lord)==='藤甲'||feed(lord)>0&&life>2)
      return offer('sweep','end',lord,risk/2);
  }
  if(base==='end'||oldCard&&slash(oldCard.name)){
   const h=hand.find(t=>cardMeta[t.name]?.type==='武器'&&(cardMeta[t.name]?.range??1)>=distance(live,m,lord)&&
      ident('card:'+t.id)&&!c.used.has('card:'+t.id));
   const horse=hand.find(t=>cardMeta[t.name]?.type==='-1马'&&ident('card:'+t.id)&&!c.used.has('card:'+t.id));
   if(!can&&hand.some(t=>slash(t.name))&&equip(m,'武器')!=='诸葛连弩'){
    if(h)return offer('reach','card:'+h.id,lord,.82);
    if(horse&&!equip(m,'-1马'))return offer('reach','card:'+horse.id,lord,.82);
   }
   if(base==='end'&&life<=2){
    const burst=hand.find(t=>aoe(t.name)&&ident('card:'+t.id)&&!c.used.has('card:'+t.id)&&armor(lord)!=='藤甲');
    if(burst&&!known.some(p=>p.hp===1))return offer('finish','card:'+burst.id,lord,.85);
   }
  }
  return;
 }
 const opts=o.filter(t=>t.targetSeat!=null&&t.targetSeat!==s);
 if(!opts.length||!old||ident('confirm'))return;
 const oldTarget=old.targetSeat==null?null:ps[old.targetSeat];
 const legal=(p:P)=>opts.find(v=>v.targetSeat===p.seat)?.id;
 const card=hand.find(q=>q.id===c.lastCard);
 const blocked=(p:P)=>{
  if(name!=='杀')return false;
  if(!card||!slash(card.name))return true;
  if(equip(m,'武器')==='青釭剑')return false;
  return armor(p)==='藤甲'&&card.name==='杀'||armor(p)==='仁王盾'&&/^(黑桃|梅花)$/.test(card.suit);
 };
 if(strip(name)){
  const aid=known.filter(p=>delay(p)&&legal(p)).sort((x,y)=>Number(delay(y)?.name==='乐不思蜀')-Number(delay(x)?.name==='乐不思蜀')||order(x)-order(y))[0];
  if(aid&&life>1&&oldTarget!==aid)return offer('relief',legal(aid),aid,Number(reaches(live,aid,lord)));
  if(oldTarget&&delay(oldTarget)&&rel[oldTarget.seat]>.25)return;
 }
 const guardValue=(p:P)=>{
  if(!legal(p)||blocked(p)||rel[p.seat]>=-.12||directed[p.seat]>=1||strip(name)&&!p.handCount&&!p.equip.length)return -99;
  return -rel[p.seat]+.56*help(p)+.38*focus(p)+.75*Number(hazard(p))+.66*Number(p.hp===1)
      -.38*feed(p)*Number(p.hp>1)+.35*Number(p.faction==='魏'&&skill(lord,'护驾'));
 };
 let rival:P|undefined,high=.7;
 for(const p of other){const v=guardValue(p);if(v>high){high=v;rival=p;}}
 const kingLegal=legal(lord)&&!blocked(lord)&&(!strip(name)||!!(lord.handCount||lord.equip.length));
 if(kingLegal&&oldTarget!==lord&&(!oldTarget||oldTarget.hp>1||life<=2))
   return offer('finish',legal(lord),lord,Math.min(1,(arriving+spent)*.5));
 if(oldTarget===lord){
   if(life<=2)return;
   if(rival&&high>1.12&&(feed(lord)>0||cover>.7||life>=4)&&arriving<1.65)
      return offer('decoy',legal(rival),rival,Math.min(1,high/3));
   if(feed(lord)>=1&&arriving<.8&&/^(杀|决斗|火攻)$/.test(name)&&m.handCount<=m.hp&&ident('cancel'))
      return offer('decoy','cancel',lord,0);
   return;
 }
 if(rival&&oldTarget!==rival&&(!oldTarget||high>guardValue(oldTarget)+.25))
   return offer('screen',legal(rival),rival,Math.min(1,high/3));
 if(oldTarget&&ident('cancel')&&oldTarget!==lord&&(rel[oldTarget.seat]>-.41||directed[oldTarget.seat]>0))
   return offer('hesitate','cancel',oldTarget,Number(m.handCount>m.hp));
 return;
}
export function gate(z:number[],w:number[]){
 if(z.length!==w.length||!z.every(Number.isFinite))throw Error('Bad siege features');
 let v=0;
 for(let i=0;i<w.length;i++)v+=z[i]*w[i];
 return 1/(1+Math.exp(-v));
}

