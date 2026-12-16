/** Paired response critic. The only model inputs come from the active seat's
 * legal V9 observation, including its long-horizon relationship estimates. */
import weightData from './weights/v10/aid/weights.json';
import type {V8Context} from './v8-core';
import {describe,type Offer} from './v10-aid-features';
const model=weightData as {
 names:string[],ensemble:number[][],threshold:number,uncertainty:number
};
const basis=model.names.map(k=>k.split('*'));
export function advantage(f:Record<string,number>){
 const x=basis.map(([a,b])=>(f[a]??0)*(b?(f[b]??0):1));
 let mean=0,squares=0;
 for(const w of model.ensemble){
   let z=0;
   for(let i=0;i<x.length;i++)z+=x[i]*w[i];
   mean+=z;squares+=z*z;
 }
 mean/=model.ensemble.length;
 return {mean,sd:Math.sqrt(Math.max(0,squares/model.ensemble.length-mean*mean))};
}
function eligible(o:Offer){
 const f=o.features;
 if(o.lock)return false;
 if(o.kind==='ask')return o.save!=='pass'&&(!f.v9||o.save==='armor'||o.save==='skill:八阵');
 if(o.kind==='heal'&&!f.v9&&(f.ally<.15||f.negative))return false;
 if((o.kind==='guard'||o.kind==='rally')&&(f.rebel||f.loyal&&f.urgency))return false;
 if(o.kind==='counter'){
   if(f.ally<.06&&!f.v9)return false;
   if((f.king||f.itself)&&f.critical&&f.v9&&f.hurt)return false;
 }
 return true;
}
/** Reserve prices are explicit priors applied to the learned advantage.
 * If a later, more urgent target in the same AOE may need the last counter,
 * price it now. Avoid treating a negation of a negation as direct damage. */
function reserve(o:Offer,c:V8Context){
 const f=o.features;
 if(o.kind==='counter'){
   const {b}=c,p=b.players[o.target],own=b.players[o.seat],hand=own.hand??[];
   const defend=o.trick==='南蛮入侵'?/^(火|雷)?杀$/:/^闪$/;
   const exposed=f.futureSelf&&!hand.some(h=>defend.test(h.name))&&!own.equip.some(x=>x.name==='藤甲');
   const later=Math.max(f.later,exposed?f.mine:0);
   const actual=f.inverse?0:f.aoe*f.scarce*Math.max(0,later-f.danger);
   const nullEffect=f.immunity||o.trick==='桃园结义'&&p.hp===p.maxHp;
   const inefficient=(f.feed&&f.ally>0||o.trick==='五谷丰登'||o.trick==='火攻'&&p.handCount>=4);
   const clearsDebuff=f.steal&&f.spoils&&f.source>.5&&f.ally>.35&&!f.inverse;
   return .21*actual+.25*Number(!!nullEffect)+.061*Number(!!inefficient)+.12*Number(!!clearsDebuff)
         +.055*f.pinch*f.scarce*(1-f.critical)-.045*f.lowPrice*f.ally;
 }
 if(o.kind==='heal')return .065*f.pinch*f.scarce+.05*f.negative+.035*f.mine*f.scarce-.045*f.stock;
 if(o.kind==='ask')return o.save==='armor'||o.save==='skill:八阵'?.055:-.04;
 return .065*f.mine*f.scarce*(1-f.critical)-.09*f.lowPrice*Number(f.ally>.45);
}
export function makeAid():(c:V8Context,v9:string)=>string{
 let seat=-1;
 return (c,v9)=>{
   if(seat<0)seat=c.d.seat;
   if(seat!==c.d.seat)throw Error('Each V10 aid actor needs its own seat');
   const o=describe(c,v9);
   if(!o||!eligible(o))return v9;
   const {mean,sd}=advantage(o.features);
   const gain=mean-reserve(o,c),margin=model.threshold+model.uncertainty*sd;
   return gain>margin?o.spend:gain< -margin?o.save:v9;
 };
}

