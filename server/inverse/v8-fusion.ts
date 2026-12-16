import {searchChoice} from './v8-search';
import {skillChoice} from './v8-skill';
import type {V8Context,Infer} from './v8-core';
import {utility} from './v8-rel';
export const active=['v7','belief','balance','plan','search','skill','skill-belief','fusion','combo'] as const;
const byName=Object.fromEntries(active.map(name=>[name,
  ['plan','balance','fusion'].includes(name)?utility(true):['skill-belief','belief'].includes(name)?utility(false):undefined]));
export function policy(name:string){
  if(!active.some(n=>n===name))throw Error(name);
  const planner=['plan','search','fusion','combo'].includes(name),skills=['skill','skill-belief','fusion','combo'].includes(name);
  const infer:Infer|undefined=byName[name];
  return {pick:(c:V8Context)=>{
    const x=skills?skillChoice(c.b,c.d,c.base,c.rel):c.base;
    if(x!==c.base||!planner)return x;
    return searchChoice(c.b,c.d,c.base,c.rel,c.lastCard,c.used);
  },infer};
}
