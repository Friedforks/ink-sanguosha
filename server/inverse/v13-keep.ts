/** Fixed candidates in the prospective replication. The lord is public.
 * No opponent classifier and no other seat's private hand or role are consulted. */
import {newActor as base} from './v10-system';
import {propose} from './v13-siege-options';

import type {V9Actor} from './v9-table';
export function newActor(arm:string):V9Actor{
 if(arm!=='redirect')throw Error('unknown strategy');
 const player=base('combined');
 return {...player,pick:c=>{
   const original=player.pick(c);
   if(c.b.players[c.d.seat].role!=='反贼'||!c.b.players.some(p=>p.alive&&p.role==='主公'&&p.hero==='界曹操'))return original;
   
   const proposed=propose(c,original);
   return proposed?.kind==='decoy'?proposed.id:original;
 }};
}
