/** One observer. Public choice sets are approximated, never read from other
 * players. An observed play is only incorporated after its alternatives are built. */
import {Ledger} from './v9-memory-features';
import {predictRoles} from './v10-mirror';
import {skill,distance,equip,slash,type Person} from './v10-risk-features';
import {cardMeta} from '../../game/catalog';
import type {Board} from './v8-belief-features';
const attack=/^(杀|雷杀|火杀|火攻|决斗|顺手牵羊|过河拆桥|乐不思蜀|兵粮寸断)$/;
const assist=/^(仁德|激将|护驾|急救|明策|节命|青囊|遗计|救援)$/;
const zero=()=>Array<number>(8).fill(0);
const compact=(x:number)=>Math.round(100*Math.max(-2,Math.min(2,x)))/100;
const group=(e:string)=>slash(e)?0:e==='决斗'||e==='火攻'?1:e==='顺手牵羊'||e==='过河拆桥'?2:3;
export type Choice={sender:number,selected:number,kind:number,ids:number[],x:number[][]};
function snapshot(p:Person){
 return {hp:p.hp,h:p.handCount,eq:p.equip.length,armor:!!equip(p,'防具'),delayed:p.judge.some(a=>a.name==='乐不思蜀'||a.name==='兵粮寸断'),
         down:!!p.flipped,alive:p.alive};
}
export class Observer{
 private owner=-1;private seen=-1;
 private ledger=new Ledger();private hits=Array.from({length:8},zero);
 private hurt=zero();private support=zero();private recent=zero();private volume=zero();
 private prev:ReturnType<typeof snapshot>[]=[];private belief:number[][]=[];
 save(){
   const {owner,seen,hits,hurt,support,recent,volume,prev,belief}=this
   return {owner,seen,hits,hurt,support,recent,volume,prev,belief}
 }
 static restore(ledger:Ledger,v?:ReturnType<Observer['save']>){
   const z=new Observer()
   z.ledger=ledger
   if(v){
     z.owner=v.owner;z.seen=v.seen;z.hits=v.hits.map(a=>a.slice())
     z.hurt=v.hurt.slice();z.support=v.support.slice();z.recent=v.recent.slice();z.volume=v.volume.slice()
     z.prev=v.prev;z.belief=v.belief
   }
   return z
 }
 observe(b:Board,s:number,modePrior?:number[][]){
   if(this.owner===-1)this.owner=s;
   if(this.owner!==s)throw Error('Separate observer per seat required');
   const ps=b.players,king=ps.find(p=>p.role==='主公')!,k=king.seat;
   if(!king||!modePrior&&(!(s===k||ps[s].role==='忠臣')||ps.length!==8))throw Error('Eight-player court only');
   const live=ps.filter(p=>p.alive),now=ps.map(snapshot);
   const shots:Choice[]=[];
   for(const e of b.events){
     if(e.seq<=this.seen)continue;
     this.seen=e.seq;
     const i=e.from;if(i==null)continue;
     const j=e.to??(e.targets?.length===1?e.targets[0]:undefined);
     const play=e.type==='card'&&e.stage==='start';
     if(play)this.volume[i]++;
     if(j==null||j===i)continue;
     if(e.type==='damage'&&j===k)this.hurt[i]+=e.amount??1;
     if((e.type==='heal'||e.type==='skill'&&assist.test(e.label))&&j===k)this.support[i]++;
     if(!play||!attack.test(e.label)||e.targets&&e.targets.length>1)continue;
     if(i!==k&&i!==s){
       const kind=group(e.label),a=ps[i],before=this.prev;
       const candidates=ps.filter(t=>t.seat!==i&&(t.alive||before[t.seat]?.alive||j===t.seat));
       const reach=cardMeta[equip(a,'武器')]?.range??1;
       const can=(p:Person)=>{
        if(kind===1||e.label==='过河拆桥'||e.label==='乐不思蜀')return true;
        if(!p.alive||!a.alive)return false;
        return distance(live,a,p)<=(kind===0?reach:e.label==='兵粮寸断'&&skill(a,'断粮')?2:1)||
              kind!==0&&skill(a,'奇才');
       };
       // Keep all plausible alternatives, marking approximate reach as a covariate.
       // The sole observed chosen index affects only the likelihood evaluation.
       const ids=candidates.map(p=>p.seat),selected=ids.indexOf(j);
       if(selected>=0&&ids.length>=2){
        const x=candidates.map(t=>{
           const z=t.seat,q=before[z]??now[z],r=this.belief[z]??[0,.3,.55,.15];
           let followers=0,revenge=0,old=0;
           for(let w=0;w<8;w++){
             old+=this.hits[w][z];followers+=+(this.hits[i][w]>0&&this.hits[z][w]>0);
             revenge+=this.hits[z][w]*Math.min(1,this.hits[w][k]);
           }
           return [+(z===k),+can(t),+can(king),q.hp/4,q.h/5,q.eq/3,+q.armor,+q.delayed,+q.down,
             +(q.hp===1),+(q.h===0),+(t.faction===king.faction),+!!(king.hero==='界曹操'),
             +['奸雄','归心','遗计','反馈','节命','放逐','武魂'].some(name=>skill(t,name)),
             +['急救','明策','仁德','龙魂','青囊'].some(name=>skill(t,name)),
             this.hits[z][k],this.hits[k][z],this.hits[z][i],this.hits[i][z],
             this.hurt[z],this.support[z],this.recent[z],this.volume[z]/6,old/4,followers/2,revenge/2,
             r[1],r[2],r[3],+(z===s),+!!before.length,Math.min(b.round/6,1),live.length/8,
             (before[k]??now[k]).hp/5,+(this.hits[i][k]>0),+(kind===0),+(kind===1),+(kind===2),+(kind===3),
             ((z+ps.length-i)%ps.length)/(ps.length-1),+(e.label==='顺手牵羊')].map(compact);
        });
        shots.push({sender:i,kind,selected,ids,x});
       }
     }
     this.hits[i][j]++;
     for(let t=0;t<8;t++)this.recent[t]*=.73;
     this.recent[j]++;
   }
   this.prev=now;
   const q=modePrior??predictRoles(b,s,this.ledger);this.belief=q;
   return {q,shots};
 }
}
export function utility(b:Board,s:number,prior:number[],post:number[][]){
 const ps=b.players,live=ps.filter(p=>p.alive);
 let court=0,red=0;
 for(const p of live){
    const [m,l,f]=post[p.seat];
    const unit=.58+.5*Math.max(0,p.hp)+.14*Math.min(7,p.handCount)+.14*p.equip.length-.36*p.judge.length;
    court+=(l+1.3*m)*unit;red+=f*unit;
 }
 const w=live.length<=4?.95:.82;
 return ps.map((p,i)=>{
    if(i===s||p.role==='主公')return 1;
    if(!p.alive)return 0;
    const [,l,r,n]=post[i];return w*(l-r+(red>court?-.07:-.67)*n)+(1-w)*prior[i];
 });
}
