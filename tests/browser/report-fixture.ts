import { give, run, table } from '../../game/card-test-support'
import { endIfWon, makeRoom, project } from '../../server/room'

const g=table(8), room=makeRoom('REPORT','owner',{size:8,name:'甲'},Date.now())
g.round=4;g.turns=26
g.players.forEach((p,i)=>{
  p.hero=['张飞','马超','黄盖','甘宁','吕蒙','周瑜','孙权','许褚'][i]
  const owner=i===0?'owner':'p'+i
  room.members[owner]=p.name
  room.seats[i]={owner,name:p.name,kind:'human'}
})
room.game=g
run(g,{k:'delayed',seat:0,card:give(g,0,'乐不思蜀','judge')})
run(g,{k:'damage',from:0,to:2,n:2},{k:'damage',from:2,to:0,n:1},{k:'damage',from:1,to:0,n:4})
endIfWon(room)
console.log(JSON.stringify(project(room,'owner',undefined)))
