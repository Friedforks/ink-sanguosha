import type {getDecision,view} from '../../game/engine';
import type {Transform,Infer} from './v8-core';
export type V9Actor={pick:Transform,infer:Infer,draft?:(b:ReturnType<typeof view>,d:NonNullable<ReturnType<typeof getDecision>>,base:string)=>string};
