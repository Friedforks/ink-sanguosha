/** Marginal log-odds contributions of three-outcome team bandit. */
import weightData from './weights/v9/draft.json';
import {policy} from './v8-fusion';
import type {V9Actor} from './v9-table';
const spec=weightData as Record<string, any>;
export type Method='joint'|'flat';
export function score(r:string,h:string,l:string,offset:number,mode:Method='joint'):number{
  let v=spec[mode+'Base'][r]?.[h]??0;
  if(mode==='flat'||r==='主公')return v;
  const f=spec.factions[h], near=offset===1||offset===7,late=offset>=5;
  function add(key:string,k:number){v+=k*(spec.joint[key]??0);}
  if(near)add('near/'+r+'/'+h,.22);
  if(f==='神'||f===spec.factions[l]){
    add('same/'+r,.24);
    if(spec.aura.includes(l))add('same-lord/'+r,.46);
  }
  add('lord-id/'+r+'/'+l+'/'+h,.18);
  if(late)add('late/'+r+'/'+h,.16);
  for(const k of spec.groups[h]??[]){
    if(near)add('close/'+r+'/'+k,.37);
    if(late)add('late-group/'+r+'/'+k,.17);
    for(const g of spec.groups[l]??[])add('link/'+r+'/'+k+'/'+g,.22);
    if(l==='界曹操')add('typical/'+r+'/'+k,.16);
  }
  return v;
}
export function draft(mode:Method,roles=['忠臣','反贼','内奸']):NonNullable<V9Actor['draft']>{
  return (b,d,x)=>{
    const r=b.players[d.seat].role!,lord=b.players.find(p=>p.role==='主公');
    if(!lord||r==='主公'||!roles.includes(r)||!d.options.every(o=>o.id.startsWith('hero:')))return x;
    const z=d.options.map(o=>score(r,o.id.slice(5),lord.hero,(d.seat-lord.seat+8)%8,mode));
    return d.options[z.indexOf(Math.max(...z))].id;
  };
}
export function newActor(name:string):V9Actor{
  if(name!=='flat'&&name!=='joint')throw Error(name);
  const v=policy('fusion');
  return {pick:v.pick,infer:v.infer!,draft:draft(name)};
}
