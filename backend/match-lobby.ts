import {inverseModel,inverseProvider} from '../lib/inverse-model'
import {change, makeRoom, type Data} from '../server/room'
import {TableError} from '../server/models'
import {checkedBans} from '../game/ranked-pool'

// This RPC builds a complete, still-unstarted lobby. The Go service commits
// its assigned participants and the room in one SQLite transaction.
export async function matchedLobby(input: Data) {
  const {members, mode, code} = input
  if (typeof code !== 'string' || !/^[A-Z2-9]{6}$/.test(code) || !Array.isArray(members)
      || members.length < 2 || members.length > 8 || !members.every(x => x && typeof x.uid === 'string'
        && /^[0-9a-f]{64}$/.test(x.uid) && typeof x.handle === 'string' && x.handle.trim())
      || new Set(members.map(m => m.uid)).size !== members.length) throw new TableError('匹配名单无效。')
  const now = Date.now(), host = members[0].uid
  const ranked=input.ranked===true
  const room = makeRoom(code, host, {...(ranked&&mode!=='team3v3'?{edition:'classic'}:{}),mode, size: members.length, name: members[0].handle, ruleset:ranked||mode==='team3v3'?'all':'standard'}, now)
  if(ranked){
    if(typeof input.season!=='number'||!Number.isSafeInteger(input.season)||input.season<1)throw new TableError('赛季无效。')
    try{room.seasonPool={season:input.season,heroes:checkedBans(room.mode!,input.bans??[])}}catch(e){throw new TableError((e as Error).message)}
  }
  for (const [index, member] of members.entries()) {
    if (member.bot === true) {
      room.seats[index] = {kind:'model', owner:member.uid, name:member.handle, ai:{
        provider:inverseProvider,model:inverseModel,endpoint:'',cipher:'',calls:0,limit:10000,keepForRematch:true,
      }}
      continue
    }
    if (index) await change(room, member.uid, {op:'join', name:member.handle}, '', now)
    await change(room, member.uid, {op:'seat', index, kind:'human'}, '', now)
  }
  return {room}
}

