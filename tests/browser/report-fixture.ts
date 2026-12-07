import { give, run, table } from '../../game/card-test-support'
import { change, endIfWon, makeRoom, project } from '../../server/room'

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
if (process.argv.includes('--rematch')) void rematch()
else {
  endIfWon(room)
  console.log(JSON.stringify(project(room,'owner',undefined)))
}

async function rematch() {
  const now=Date.now(), endpoint='https://models.example.com/v1/chat/completions'
  room.members.watcher='看客'
  room.seats[7]={owner:'p1',kind:'model',name:'试牌模型',ai:{
    provider:'custom',model:'dry-run',endpoint,calls:2,limit:2,cipher:'fixture'
  }}
  const views=()=>Object.fromEntries(['owner','p1','watcher'].map(uid=>[uid,project(room,uid,undefined,now)]))
  endIfWon(room)
  const ended=views()
  await change(room,'owner',{op:'rematch',matchNumber:1},'',now)
  const pending=views()
  await change(room,'p1',{op:'seat',index:7,kind:'model',provider:'custom',model:'dry-run',
    name:'试牌模型',endpoint,key:'fixture',effort:'auto',limit:5,keepForRematch:true},btoa('r'.repeat(32)),now)
  const ready=views()
  await change(room,'owner',{op:'start',matchNumber:2},'',now)
  console.log(JSON.stringify({ended,pending,ready,started:views()}))
}
