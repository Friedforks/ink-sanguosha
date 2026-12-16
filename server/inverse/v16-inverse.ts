/** Conditional behavior inversion over observed directed attacks.
 * One instance per observing player per game. No state shared with allies. */
import weightData from './weights/v16/inverse/weights.json';
import {newActor as v13} from './v13-keep';
import type {V9Actor} from './v9-table';
import type {Board} from './v8-belief-features';
import {Observer,utility,type Choice} from './v16-inverse-features';

type Weights={
 mlp:[number[][],number[],number[][],number[]],calibration:number[][],
 gate:{catalog:string[],mass:number[][],threshold:number}
};
const weights:Weights=weightData as unknown as Weights;
const {gate,calibration,mlp:[W,B,V,A]}=weights;
const trios=()=>[0,0,0];
const clip=(v:number,c:number)=>Math.max(-c,Math.min(c,v));

/** Prior reliability cue, using the frozen V10 public-lineup likelihood ratio. */
export function lineup(b:Board){
 const names=b.players.filter(p=>p.role!=='主公').map(p=>p.hero);
 if(names.length!==7||new Set(names).size!==7)return 0;
 let modern=0,other=0;
 for(const name of names){
   const i=gate.catalog.indexOf(name);
   if(i===-1)return 0;
   modern+=gate.mass[0][i];other+=gate.mass[1][i];
 }
 return +(modern-Math.log(.75+.25*Math.exp(other))>gate.threshold);
}
/** Score every plausible alternative under each sender hypothesis.
 * This is a three-head model of the target, trained on observed target indices. */
export function evidence(e:Choice){
 const den=trios(),picked=trios();
 for(let t=0;t<e.x.length;t++){
   const x=e.x[t],score=A.slice();
   for(let j=0;j<B.length;j++){
     let h=B[j];
     for(let i=0;i<x.length;i++)h+=x[i]*W[j][i];
     const a=Math.tanh(h);
     for(let k=0;k<3;k++)score[k]+=V[k][j]*a;
   }
   for(let k=0;k<3;k++){
     den[k]+=Math.exp(score[k]);
     if(t===e.selected)picked[k]=score[k];
   }
 }
 const v=picked.map((x,k)=>x-Math.log(den[k]));
 const mean=(v[0]+v[1]+v[2])/3;
 return v.map(x=>clip(x-mean,4));
}
export function balance(z:number[][],totals:number[]){
 for(let i=0;i<=128;i++){
   const mass=trios();
   for(const row of z){
     const sum=row[0]+row[1]+row[2];
     for(let k=0;k<3;k++){row[k]/=sum;mass[k]+=row[k];}
   }
   if(mass.every((x,k)=>Math.abs(x-totals[k])<1e-8))return;
   if(i===128){
     // Near a permutation, alternating scaling can converge slowly.
     // Transfer any remaining rounding residual without changing row sums.
     for(let k=0;k<3;k++)for(let l=0;l<3;l++){
       const d=Math.min(mass[k]-totals[k],totals[l]-mass[l]);
       if(d<=1e-12)continue;
       for(const row of z){
         const frac=row[k]*d/mass[k];row[k]-=frac;row[l]+=frac;
       }
       mass[k]-=d;mass[l]+=d;
     }
     return;
   }
   for(const row of z)for(let k=0;k<3;k++)row[k]*=totals[k]/Math.max(1e-10,mass[k]);
 }
}
export class Update{
 private state=Array.from({length:8},()=>Array<number>(26).fill(0));
 private active?:number;
 save(){return {state:this.state,active:this.active}}
 static restore(v?:ReturnType<Update['save']>){
   const a=new Update()
   if(v){a.state=v.state.map(row=>row.slice());a.active=v.active}
   return a
 }
 update(q:number[][],events:Choice[],ids:number[],context:Board|number,quotas?:number[]|null){
   if(this.active==null)this.active=typeof context==='number'?context:lineup(context);
   for(const e of events){
     const i=e.sender,j=e.ids[e.selected],a=this.state[i],b=this.state[j];
     const d=evidence(e);
     for(let h=0;h<3;h++){
       a[h]+=d[h];a[3+h]=.57*a[3+h]+d[h];
       if(!a[24])a[6+h]=d[h];
       a[9+e.kind*3+h]+=d[h];b[21+h]+=d[h];
     }
     a[24]++;b[25]++;
   }
   if(ids.length<2&&quotas!==null)return q;
   const totals=trios();
   const z=ids.map(i=>{
     const p=q[i].slice(1),f=this.state[i].map(x=>clip(x,5));
     f[24]*=.5;f[25]*=.5;
     const l=p.map(x=>Math.max(-6,Math.log(Math.max(1e-12,x)))/3);
     f.push(...l,...l.map(x=>x*(1-this.active!)),...p,...p.map(x=>x*(1-this.active!)));
     return p.map((v,k)=>{
       totals[k]+=v;
       let s=0;
       for(let j=0;j<f.length;j++)s+=f[j]*calibration[j][k];
       return v*Math.exp(clip(s,4));
     });
   });
   // Open teams and unrevealed kingdom seats have no fixed identity quotas.
   if(quotas===null){
     for(const row of z){const sum=row[0]+row[1]+row[2];for(let k=0;k<3;k++)row[k]/=sum}
   }else balance(z,quotas??totals.map(Math.round));
   const out=q.slice();
   ids.forEach((i,j)=>out[i]=[0,...z[j]]);
   return out;
 }
}
export function newActor(name:string):V9Actor{
 if(name!=='inverse')throw Error('Expected inverse');
 const old=v13('redirect'),history=new Observer(),adjust=new Update();
 return {...old,infer:(b,s,prior)=>{
   const role=b.players[s].role;
   if(role!=='主公'&&role!=='忠臣')return old.infer(b,s,prior);
   const {q,shots}=history.observe(b,s);
   const ids=b.players.filter(p=>p.alive&&p.seat!==s&&p.role!=='主公').map(p=>p.seat);
   return utility(b,s,prior,adjust.update(q,shots,ids,b));
 }};
}


