import {adjustment} from './v10-density';
/** Long-horizon public evidence. Create one fresh infer function per seat
 * per game. Only relative-utility conversion is shared with V8 strategic.
 * Returns absolute seat order from predictRoles. */
import weightData from './weights/v9/memory/weights.json';
import type {Infer} from './v8-core';
import {features,type Board} from './v8-belief-features';
import {predictRoles as frozen} from './v8-belief';
import {predictRoles as stable} from './v8-belief-robust';
import {Ledger,EDGE,NODE} from './v9-memory-features';

const tables=weightData as Record<string, any>;
const matrix=(name:string)=>Float64Array.from((tables[name+'.weight'] as number[][]).flat());
const bias=(name:string)=>Float64Array.from(tables[name+'.bias'] as number[]);
const start=matrix('start'),b0=bias('start'),edge=matrix('relate');
const step1=matrix('step1'),b1=bias('step1'),step2=matrix('step2'),b2=bias('step2');
const score=matrix('score'),bs=bias('score'),H=b0.length;
const [t0,t1]=tables.temperature as number[];
const rosters:number[][]=[];
for(let spy=1;spy<8;spy++)for(let a=1;a<8;a++)for(let b=a+1;b<8;b++){
  if(a===spy||b===spy)continue;
  const r=[0,2,2,2,2,2,2,2];r[spy]=3;r[a]=1;r[b]=1;
  rosters.push(r);
}
const legal=new Map<number,number[][]>();
function permitted(vis:Int32Array){
  let code=0;
  for(let i=0;i<8;i++)code=code*5+vis[i];
  const hit=legal.get(code);
  if(hit)return hit;
  const support=rosters.filter(r=>r.every((v,i)=>!vis[i]||v===vis[i]-1));
  if(!support.length)throw Error('Revealed roles contradict military8 quotas');
  legal.set(code,support);
  return support;
}
function linear(x:Float64Array,n:number,w:Float64Array,b:Float64Array,relu=true){
  const z=new Float64Array(8*b.length);
  for(let i=0;i<8;i++)for(let j=0;j<b.length;j++){
    let s=b[j];
    for(let k=0;k<n;k++)s+=x[i*n+k]*w[j*n+k];
    z[i*b.length+j]=relu?Math.max(0,s):s;
  }
  return z;
}

export function predictRoles(b:Board,seat:number,ledger=new Ledger()):number[][]{
  const f=features(b,seat),support=permitted(f.vis);
  ledger.update(b);
  const out=Array.from({length:8},()=>[0,0,0,0]);
  const energies=new Float64Array(support.length);
  if(support.length>1&&b.phase!=='选将'){
    const {history,intent}=ledger.snapshot();
    const original=frozen(b,seat),robust=stable(b,seat);
    const x=new Float64Array(8*42);
    for(let i=0;i<8;i++){
      const j=(i+f.lord)%8;
      x.set(f.x.subarray(i*24,i*24+24),i*42);
      x.set(original[j],i*42+24);
      x.set(robust[j],i*42+28);
      x.set(intent.subarray(i*NODE,(i+1)*NODE),i*42+32);
    }
    let h=linear(x,42,start,b0);
    const g=new Float64Array(64),k=new Float64Array(64);
    const potentials=new Float64Array(64*20);
    const used:number[]=[];
    for(let pos=0;pos<64;pos++){
      const off=pos*20;
      let seen=false;
      for(let j=0;j<EDGE;j++){
        const value=history[pos*EDGE+j];
        if(!value)continue;
        seen=true;
        for(let t=0;t<20;t++)potentials[off+t]+=edge[t*EDGE+j]*value;
      }
      if(!seen)continue;
      const rev=(pos%8)*8+(pos>>3);
      g[pos]+=Math.tanh(potentials[off]);g[rev]+=Math.tanh(potentials[off+1]);
      k[pos]+=Math.tanh(potentials[off+2]);k[rev]+=Math.tanh(potentials[off+3]);
      used.push(pos);
    }
    for(let round=0;round<2;round++){
      const z=new Float64Array(H*3*8);
      for(let i=0;i<8;i++){
        z.set(h.subarray(i*H,(i+1)*H),3*H*i);
        for(let j=0;j<8;j++){
          const a=g[8*i+j],v=k[8*i+j];
          if(!a&&!v)continue;
          for(let l=0;l<H;l++){
            z[(3*i+1)*H+l]+=a*h[j*H+l];
            z[(3*i+2)*H+l]+=v*h[j*H+l];
          }
        }
      }
      h=round?linear(z,3*H,step2,b2):linear(z,3*H,step1,b1);
    }
    const u=linear(h,H,score,bs,false);
    for(let i=0;i<8;i++)for(let r=0;r<4;r++){
      u[i*4+r]+=t0*Math.log(Math.max(.0001,x[i*42+24+r]))+
                  t1*Math.log(Math.max(.0001,x[i*42+28+r]));
    }
    for(let t=0;t<support.length;t++){
      const roles=support[t];
      let v=0;
      for(let i=0;i<8;i++)v+=u[i*4+roles[i]];
      for(const p of used)v+=potentials[p*20+4+roles[p>>3]*4+roles[p%8]];
      energies[t]=v+adjustment(b,seat,ledger,f.lord,roles);
    }
  }
  const high=Math.max(...energies);
  let mass=0;
  for(let t=0;t<support.length;t++){
    const prob=Math.exp(energies[t]-high);mass+=prob;
    for(let i=0;i<8;i++)out[(i+f.lord)%8][support[t][i]]+=prob;
  }
  if(!Number.isFinite(mass)||mass<=0)throw Error('Invalid posterior');
  for(const row of out)for(let j=0;j<4;j++)row[j]/=mass;
  return out;
}

export function makeInfer(ledger=new Ledger()):Infer{
  let owner=-1;
  return (b,s,prior)=>{
    if(owner<0)owner=s;
    if(owner!==s)throw Error('Create one V9 memory per acting seat');
    const ps=b.players,me=ps[s],r=me.role!;
    const post=predictRoles(b,s,ledger),lord=ps.find(p=>p.role==='主公')!;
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
        r==='内奸'&&lord.hp>=3?.18:1;
      if(!p.alive)return 0;
      const [,l,f,n]=post[i];
      if(r==='内奸'){
        return l*(-.5+mix*.71)+f*(-.5-mix*.71);
      }
      const time=alive.length<=4?.95:.82;
      const attitude=r==='反贼'?f-l-.58*n:l-f+(rebs>court?-.07:-.67)*n;
      return time*attitude+(1-time)*prior[i];
    });
  };
}


