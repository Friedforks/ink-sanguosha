import type { Game } from './types'

/** Seats are stable account/hand ids. Only the clockwise order can change in a match. */
export function ringOffset(seat:number, start:number, count:number, tableOrder?:readonly number[]){
  return tableOrder
    ? (tableOrder.indexOf(seat)-tableOrder.indexOf(start)+count)%count
    : (seat-start+count)%count
}
export function seatAt(g:{tableOrder?:readonly number[];players:readonly unknown[]}, start:number, offset:number){
  const n=g.players.length
  return g.tableOrder?g.tableOrder[(g.tableOrder.indexOf(start)+offset+n)%n]:(start+offset+n)%n
}
export function nextSeat(g:Game, start:number){
  return seatAt(g,start,1)
}
export function swapSeats(g:Game, a:number, b:number){
  if(a===b||!g.players[a]?.alive||!g.players[b]?.alive)return false
  const seats=g.tableOrder?.slice()??g.players.map((_,i)=>i)
  const ai=seats.indexOf(a),bi=seats.indexOf(b)
  if(ai<0||bi<0)return false
  seats[ai]=b;seats[bi]=a
  if(seats.every((seat,i)=>i===seat))delete g.tableOrder
  else g.tableOrder=seats
  return true
}
