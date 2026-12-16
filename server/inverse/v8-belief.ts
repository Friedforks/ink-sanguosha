/** Fast CPU inference for the exact eight-seat joint identity model.
 * Input: the acting player's normal view. Output: absolute seat order, then
 * 主公 / 忠臣 / 反贼 / 内奸. Uses no Game, observer IDs from other seats or logits.
 */
import weightData from './weights/v8/belief/weights.json';
import {features,D,E,type Board} from './v8-belief-features';

const tables=weightData as Record<string, any>;
const matrix=(name:string)=>Float64Array.from((tables[name+'.weight'] as number[][]).flat());
const bias=(name:string)=>Float64Array.from(tables[name+'.bias'] as number[]);
const hero=matrix('hero'),prior=matrix('prior'),edge=matrix('relate');
const start=matrix('start'),b0=bias('start');
const step1=matrix('step1'),b1=bias('step1'),step2=matrix('step2'),b2=bias('step2');
const score=matrix('score'),bs=bias('score'), H=b0.length;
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

export function predictRoles(b:Board,seat:number):number[][]{
  const f=features(b,seat), support=permitted(f.vis);
  const out=Array.from({length:8},()=>[0,0,0,0]);
  const energies=new Float64Array(support.length);
  if(support.length>1&&b.phase!=='选将'){
    const x=new Float64Array((D+8)*8);
    for(let i=0;i<8;i++){
      for(let k=0;k<D;k++)x[i*(D+8)+k]=f.x[i*D+k];
      for(let k=0;k<8;k++)x[i*(D+8)+D+k]=hero[f.hero[i]*8+k];
    }
    let h=linear(x,D+8,start,b0);
    // Matrix entries consist of two directed gate pairs and one symmetric
    // same-camp log potential. Empty event pairs always have zero weight.
    const g=new Float64Array(64),k=new Float64Array(64),pair=new Float64Array(64);
    const used:number[]=[];
    for(let p=0;p<64;p++){
      let a=0,b=0,c=0,d=0,v=0,seen=false;
      for(let j=0;j<E;j++){
        const t=f.edge[p*E+j];if(!t)continue;
        seen=true;
        a+=edge[j]*t;b+=edge[E+j]*t;c+=edge[2*E+j]*t;d+=edge[3*E+j]*t;v+=edge[4*E+j]*t;
      }
      if(!seen)continue;
      const rev=(p%8)*8+(p>>3);
      g[p]+=Math.tanh(a);g[rev]+=Math.tanh(b);
      k[p]+=Math.tanh(c);k[rev]+=Math.tanh(d);
      pair[p]=v;used.push(p);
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
    for(let i=0;i<8;i++)for(let r=0;r<4;r++)u[i*4+r]+=prior[f.hero[i]*4+r];
    for(let t=0;t<support.length;t++){
      const r=support[t];
      let s=0;
      for(let i=0;i<8;i++)s+=u[i*4+r[i]];
      for(const p of used)if(Math.max(1,r[p>>3])===Math.max(1,r[p%8]))s+=pair[p];
      energies[t]=s;
    }
  }
  const high=Math.max(...energies);
  let mass=0;
  for(let t=0;t<support.length;t++){
    const prob=Math.exp(energies[t]-high);mass+=prob;
    for(let i=0;i<8;i++)out[(i+f.lord)%8][support[t][i]]+=prob;
  }
  if(!Number.isFinite(mass)||mass<=0)throw Error('Nonfinite identity prediction');
  for(const row of out)for(let j=0;j<4;j++)row[j]/=mass;
  return out;
}

