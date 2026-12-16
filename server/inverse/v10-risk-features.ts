import type {V8Context} from './v8-core';
import {heroesForRuleset,cardMeta} from '../../game/catalog';
type B=V8Context['b'];
export type Person=B['players'][number];
const hs=new Map(heroesForRuleset('all').map(h=>[h.name,new Set(h.skills.map(a=>a.name))]));
export const skill=(p:Person,k:string)=>!p.silenced&&!p.disabledSkills?.includes(k)&&(!!hs.get(p.hero)?.has(k)||!!p.extraSkills?.includes(k));
export const slash=(name:string)=>/^(雷|火)?杀$/.test(name);
export function equip(p:Person,k:string){return p.equip.find(c=>cardMeta[c.name]?.type===k)?.name??''}
export function distance(ps:Person[],a:Person,p:Person){
  const d=Math.abs(ps.indexOf(a)-ps.indexOf(p));
  return Math.max(1,Math.min(d,ps.length-d)+Number(!!equip(p,'+1马'))+Number(skill(p,'飞影'))+Number(skill(p,'义从')&&p.hp<=2)
    -Number(!!equip(a,'-1马'))-Number(skill(a,'马术'))-Number(skill(a,'义从')&&a.hp>2));
}
export function vector(b:B,s:number,j:number,rel:number[]){
  const ps=b.players,live=ps.filter(p=>p.alive),p=ps[j],lord=ps.find(a=>a.role==='主公')!,m=ps[s],h=p.handCount;
  const armor=equip(p,'防具');
  const rank=(k:number)=>(k-b.active+8)%8;
  const next=rank(j)||8;
  let incoming=0, reach=0, total=0, hand=0, turn=0;
  for(const q of live){
    if(p===q)continue;
    const t=j===s?Math.max(0,-rel[q.seat]):Math.max(0,rel[q.seat]);
    total+=t;
    if(rank(q.seat)<next){
      turn++;incoming+=t;
      if(distance(live,q,p)<=(cardMeta[equip(q,'武器')]?.range??1))reach+=t;
      hand+=t*q.handCount;
    }
  }
  let caught=0,miss=0,spent=0,spentSlash=0,cards=0,draw=0,blows=0,picked=0,delay=0,turnover=0,heal=0,aoe=0,attempt=0,last=0;
  let dirty=0;
  for(const e of b.events){
    if(e.to===j&&e.type==='draw'){draw+=e.amount??1;miss*=.3;caught*=.3;last=1;dirty=0;}
    if(e.from===j&&e.type==='card'){
      if(e.stage==='start'){cards++;if(slash(e.label))spentSlash++;dirty++;last=-1;}
      if(e.stage==='response'){
        if(e.label==='闪')spent++;
        if(slash(e.label))spentSlash++;
        dirty++;
      }
    }
    if(e.to===j&&e.type==='damage'){
      blows+=e.amount??1;
      if(slash(e.label)||e.label==='万箭齐发')miss=1;
      if(e.label==='南蛮入侵'||e.label==='决斗')caught=1;
    }
    if(e.to===j&&e.type==='heal')heal++;
    if(e.type==='card'&&e.stage==='start'&&e.from!==j&&(e.to===j||e.targets?.includes(j))){
      if(slash(e.label))attempt++;
      if(/^(兵粮寸断|乐不思蜀)$/.test(e.label))delay++;
      if(/^(过河拆桥|顺手牵羊)$/.test(e.label))picked++;
      if(/^(万箭齐发|南蛮入侵)$/.test(e.label))aoe++;
    }
    if(e.from===j&&e.type==='skill')turnover++;
  }
  return [Number(s===j),Number(j===lord.seat),Number(s===lord.seat),+(m.role==='内奸'),+(m.role==='反贼'),
      +(b.round===1),Math.min(b.round,8)/5,live.length/8,Math.min(9,h)/5,+(h===1),+(h===2),+(h===0),
      p.hp/5,+(p.hp===1),p.maxHp/5,Math.min(6,h-p.hp)/4,p.equip.length/3,p.judge.length/2,
      +!!p.flipped,+!!p.chained,+(armor==='八卦阵'),+(armor==='藤甲'),+(armor==='仁王盾'),+(armor==='白银狮子'),
      +!!armor,+!!equip(p,'+1马'),+(equip(p,'武器')==='诸葛连弩'),next/8,distance(live,lord,p)/4,
      total/4,incoming/4,reach/3,hand/12,turn/7,rel[j],lord.hp/5,
      ...['倾国','龙胆','龙魂','武圣','武神','急救','八阵','雷击','空城','看破','咆哮','奸雄','归心','遗计','节命','悲歌','英姿','集智','连营','制衡'].map(k=>Number(skill(p,k))),
      caught,miss,spent/2,spentSlash/2,cards/4,draw/4,blows/3,picked/2,delay/2,turnover/4,heal/2,aoe/2,attempt/3,last,dirty/4];
}
