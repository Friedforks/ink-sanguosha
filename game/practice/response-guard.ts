import type { Game } from '../types'

type ResponseMenu = {
  seat:number
  root:string
  action:string
  cancelled:Set<string>
  nextCounter:number
}

const menus = new WeakMap<Game,ResponseMenu>()

// A cancelled payment reopens the same response with a fresh decision id.
// Suppress only the abandoned branch until this response ends. Never use
// another seat's choices or a different game's history to disallow payment.
export function guardPracticeResponse(g:Game,choice:string,logits?:Float32Array):string {
  const d=g.decision
  if(!d)return choice
  const previous=menus.get(g)
  const menu=previous?.seat===d.seat&&previous.nextCounter===g.counter?previous:undefined
  const ids=d.options.map(o=>o.id)
  const chosen=d.options.find(o=>o.id===choice)
  if(ids.includes('pass')&&d.options.some(o=>o.next.some(t=>t.req?.k==='response'))){
    const root=JSON.stringify([d.prompt,ids,g.turns,g.events?.at(-1)?.seq])
    const cancelled=menu?.root===root?menu.cancelled:new Set<string>()
    if(cancelled.has(choice)){
      let best=-1
      if(logits)for(let i=0;i<Math.min(logits.length,ids.length);i++){
        if(!cancelled.has(ids[i])&&(best<0||logits[i]>logits[best]))best=i
      }
      choice=best<0?'pass':ids[best]
    }
    const option=d.options.find(o=>o.id===choice)
    if(option?.next.some(t=>t.req?.k==='response'&&t.k!=='payResponse')){
      menus.set(g,{root,seat:d.seat,action:choice,cancelled,nextCounter:g.counter+1})
    }else menus.delete(g)
  }else if(menu&&d.options.some(o=>o.id==='cancel'&&o.next[0]?.k==='response')){
    if(chosen?.id==='cancel')menu.cancelled.add(menu.action)
    menu.nextCounter=g.counter+1
  }else menus.delete(g)
  return choice
}
