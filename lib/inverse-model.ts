import {validModeSize,type TableMode} from '../game/room-rules'
export const inverseProvider = 'ink-v16'
export const inverseModel = '墨阵 V16 Inverse'
export function supportsInverse(room: {mode?:string;size:number;ruleset?:string;draftMode?:string;dualCommand?:boolean}) {
  return !room.dualCommand && validModeSize((room.mode ?? 'standard') as TableMode, room.size)
}
