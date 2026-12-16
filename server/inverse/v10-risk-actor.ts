import {searchChoice} from './v10-search';
import {stock} from './v10-risk';
import {skillChoice} from './v8-skill';
import {newActor as frozen} from './v9-ninth';
import type {V8Context} from './v8-core';
export function readChoice(c:V8Context){
  const x=skillChoice(c.b,c.d,c.base,c.rel);
  return x!==c.base?x:searchChoice(c.b,c.d,c.base,c.rel,c.lastCard,c.used);
}
export function newActor(name:string){
  const a=frozen('ninth');
  if(!['stock','read','risk'].includes(name))throw Error(name);
  return {...a,pick:(c:V8Context)=>{
    const v=name==='stock'?a.pick(c):readChoice(c);
    return name==='read'?v:stock(c,v);
  }};
}
