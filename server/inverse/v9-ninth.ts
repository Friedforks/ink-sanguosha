/** Sealed evaluation config, instantiated once per game and seat. */
import {makeInfer} from './v9-memory';
import {draft} from './v9-draft';
import {policy} from './v8-fusion';
import type {V9Actor} from './v9-table';
const base=policy('fusion'),select=draft('joint',['忠臣','反贼']);
export function newActor(name:string):V9Actor{
  if(!['memory','ninth','selection'].includes(name))throw Error(name);
  return {pick:base.pick,infer:name==='selection'?base.infer!:makeInfer(),
    draft:name==='memory'?undefined:select};
}
