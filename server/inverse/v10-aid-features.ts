import { ringOffset } from '../../game/seat-order'
/** Public response menus, shared resource pressure and pending-chain hazards. */
import type {V8Context} from './v8-core';
import {heroesForRuleset} from '../../game/catalog';
const skills=new Map(heroesForRuleset('all').map(h=>[h.name,h.skills.map(s=>s.name)]));
const rescue=/^是否救 /,counter=/^是否无懈/,assist=/^是否为 .+ 的(护驾|激将)/;
const keep:Record<string,number>={桃:10,酒:7,无懈可击:8,闪:6,杀:4,火杀:5,雷杀:5};
const abs=Math.abs,positive=(x:number)=>Math.max(x,0);
export function describe({b,d,rel}:V8Context,v9:string){
 const ps=b.players,s=d.seat,m=ps[s],q=d.prompt;
 const request=d.options.some(x=>x.id==='lord');
 const kind=counter.test(q)?'counter':rescue.test(q)?'heal':assist.test(q)?q.includes('护驾')?'guard':'rally':request?'ask':'';
 if(!kind||!d.options.some(x=>x.id==='pass'))return;
 const B=b.resolution,targets=B?.targets??[],hand=m.hand??[],alive=ps.filter(p=>p.alive),lord=ps.find(p=>p.role==='主公');
 const t=kind==='counter'?ps.find(p=>q.endsWith('目标：'+p.name)):kind==='heal'?ps.find(p=>q.startsWith('是否救 '+p.name+'（')):request?m:ps.find(p=>q.startsWith('是否为 '+p.name+' 的'));
 if(!t||!lord||kind==='heal'&&t===m)return;
 const trick=kind==='counter'?(B?.name??q.slice(4).split('？')[0]):kind;
 const candidates=d.options.filter(x=>x.id!=='pass'&&x.id!=='cancel');
 const cost=(id:string)=>{
   if(id==='armor'||id==='skill:八阵'||id==='lord')return 0;
   const card=hand.find(c=>id.endsWith(':'+c.id));
   return keep[card?.name??'']??3;
 };
 const min=candidates.filter(x=>!request||x.id!=='lord').sort((x,y)=>cost(x.id)-cost(y.id))[0];
 const spend=request?'lord':v9==='pass'?min?.id:v9,save=request?(v9==='lord'?(min?.id??'pass'):v9):'pass';
 if(!spend||spend===save)return;
 const has=(p:typeof m,r:RegExp)=>skills.get(p.hero)?.some(x=>r.test(x))??false;
 const lock=kind==='heal'&&t===lord;
 const hurt=/南蛮入侵|万箭齐发|决斗|火攻/.test(trick),aoe=/南蛮入侵|万箭齐发/.test(trick);
 const beneficial=/无中生有|桃园结义|五谷丰登/.test(trick);
 const inverse=q.startsWith('是否无懈上一张'),dir=kind==='counter'?(beneficial?-1:1)*(inverse?-1:1):1;
 const relation=rel[t.seat],ally=relation*dir,source=rel[b.active];
 let later=0,pending=0,allies=0,pressure=0,backups=0,reserve=0,competition=0;
 const ord=(j:number)=>ringOffset(j,b.active,8,b.tableOrder);
 for(const p of alive){
   if(p===m)continue;
   const f=positive(rel[p.seat]),h=positive(-rel[p.seat]);
   allies+=f;
   const risk=(p===lord?1.6:1)*(p.hp<=1?1:p.hp===2?.5:.16)/(1+.19*p.handCount);
   if(p!==t)reserve+=f*risk;
   const behind=ord(p.seat)>ord(s);
   if(behind){backups+=f*Math.min(1,p.handCount*.17);competition+=h*Math.min(1,p.handCount*.14)}
   if(ord(p.seat)>0)pressure+=h*(.7+.11*Math.min(5,p.handCount));
   if(p!==t&&targets.some(y=>y.seat===p.seat&&y.state==='pending')){pending++;later=Math.max(later,f*risk)}
 }
 const itself=+(m===t),king=+(t===lord),ruler=+(m===lord),other=kind==='counter'&&/顺手牵羊|过河拆桥|借刀杀人/.test(trick);
 const reserveSelf=m.hp<=1?1:m.hp===2?.6:.15;
 const futureSelf=+(t!==m&&targets.some(y=>y.seat===m.seat&&y.state==='pending'));
 const vulnerability=(t.hp<=1?1:t.hp===2?.6:.2)/(1+t.handCount*.23);
 const hp=Math.max(0,t.hp);
 const urgency=+(lord.hp<=1),a=+(kind==='heal'),allyHeal=a*relation;
 const features={
   bias:1,heal:a,guard:+(kind==='guard'),rally:+(kind==='rally'),ask:+request,
   aid:+(kind!=='counter'&&!a),ruler,loyal:+(m.role==='忠臣'),rebel:+(m.role==='反贼'),spy:+(m.role==='内奸'),
   scarce:+(candidates.length<=1),stock:Math.min(2,candidates.length-1),cost:cost(spend)/8,lowPrice:+(cost(spend)<5),
   mine:reserveSelf,time:Math.min(1,b.round/5),early:+(b.round===1),living:alive.length/8,
   urgency,king,itself,danger:vulnerability,empty:+!t.handCount,hand:Math.min(1,t.handCount/6),
   deficit:Math.min(1,(t.maxHp-hp)/3),healthy:+(t.hp>=t.maxHp),critical:+(t.hp<=1),
   spoils:+(t.judge.length>0),negative:+(t.hp<0),bonus:+(a&&t===lord&&m.faction==='吴'&&has(t,/救援/)),
   peach:Math.min(2,hand.filter(x=>x.name==='桃').length),
   ally,abs:abs(ally),vital:ally*vulnerability,allyKing:ally*king,allyHeal,source,against:source*dir,
   uncertain:1-abs(relation),trust:Math.sign(ally)*Math.sqrt(abs(ally)),
   behind:backups,competition,pressure:pressure/3,allies:allies/3,reserve,later,pending:pending/4,
   futureSelf,keepSelf:futureSelf*reserveSelf,pinch:urgency*positive(rel[lord.seat])*(1-king),
   spendLast:reserveSelf*+(candidates.length===1),askCost:request?cost(save)/8:0,
   inverse:+inverse,depth:(B?.counter?.depth??0)/2,aoe:+aoe,hurt:+hurt,beneficial:+beneficial,steal:+other,
   saveCritical:ally*+(hurt&&t.hp<=1),valuable:ally*+(hurt||/乐不思蜀|兵粮寸断|无中生有/.test(trick)),
   chain:ally*+(!!t.chained&&trick==='铁索连环'),delay:+/乐不思蜀|兵粮寸断/.test(trick),
   feed:+(hurt&&t.hp>1&&has(t,/归心|奸雄|遗计|反馈|放逐|节命|称象/)),
   immunity:+(aoe&&t.equip.some(c=>c.name==='藤甲')||trick==='南蛮入侵'&&has(t,/祸首|巨象/)),
   counter:+(kind==='counter'),recover:+(a&&m.hp<=1),
   v9:+(v9===spend),...{['cause_'+trick]:1}
 };

 return {kind,trick,features,spend,save,lock,seat:s,role:m.role!,target:t.seat};
}
export type Offer=NonNullable<ReturnType<typeof describe>>;

