/** Controlled two-arm comparison. Same legal menus and V9 draft; only the active seat is changed. */
import {newActor as frozen} from './v9-ninth';
import {makeInfer} from './v10-mirror';
import {readChoice} from './v10-risk-actor';
import {stock} from './v10-risk';
import {makeAid} from './v10-aid';
import type {V8Context} from './v8-core';
export function newActor(name:string){
  const core=frozen('ninth'),infer=makeInfer();
  if(name==='mirror')return {...core,infer};
  if(name!=='combined')throw Error(name);
  const help=makeAid();
  return {...core,infer,pick:(c:V8Context)=>{
    const role=c.b.players[c.d.seat].role;
    const plan=role==='主公'||role==='反贼';
    const action=plan?stock(c,readChoice(c)):core.pick(c);
    return role==='忠臣'||role==='反贼'?help(c,action):action;
  }};
}
