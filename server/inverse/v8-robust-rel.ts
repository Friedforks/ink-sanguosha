/** Utilities relative to the acting seat, never using unexposed identity labels. */
import {predictRoles} from './v8-belief-robust';
import type {Infer} from './v8-core';
export function utility(strategic:boolean):Infer{
  return (b,s,prior)=>{
    const ps=b.players,me=ps[s],r=me.role!;
    const post=predictRoles(b,s),lord=ps.find(p=>p.role==='主公')!;
    const alive=ps.filter(p=>p.alive),duel=alive.length===2;
    let court=0,rebs=0;
    for(const p of alive){
      const [m,l,f]=post[p.seat];
      const combat=.58+.5*Math.max(0,p.hp)+.14*Math.min(7,p.handCount)+.14*p.equip.length-.36*p.judge.length;
      court+=(l+1.3*m)*combat;rebs+=f*combat;
    }
    const mix=Math.tanh(.38*(rebs-court)+.52+1.1*Number(lord.hp===1));
    return ps.map((p,i)=>{
      if(s===i)return 1;
      if(i===lord.seat)return r==='反贼'||r==='内奸'&&duel?-1:
        strategic&&r==='内奸'&&lord.hp>=3?.18:1;
      if(!p.alive)return 0;
      const [,l,f,n]=post[i];
      if(r==='内奸'){
        if(!strategic){
          const more=4-ps.filter(a=>!a.alive&&a.role==='反贼').length>=2-ps.filter(a=>!a.alive&&a.role==='忠臣').length;
          return -(more?f+.1*l:l+.1*f);
        }
        return l*(-.5+mix*.71)+f*(-.5-mix*.71);
      }
      const val=r==='反贼'?f-l-.32*n:l-f-.42*n;
      if(!strategic)return val;
      const time=alive.length<=4?.95:.82;
      const attitude=r==='反贼'?f-l-.58*n:l-f+(rebs>court?-.07:-.67)*n;
      return time*attitude+(1-time)*prior[i];
    });
  };
}
