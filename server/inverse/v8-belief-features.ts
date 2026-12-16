/** Shared training and serving features. The numeric layout rotates the
 * visible Lord to vertex zero. No raw Game, logs or hidden cards accepted. */
import type {view} from '../../game/engine';
import {heroToId,roleToIndex} from './vocab';

export type Board=ReturnType<typeof view>;
const harmful=/^(杀|火杀|雷杀|决斗|过河拆桥|顺手牵羊|火攻|借刀杀人|乐不思蜀|兵粮寸断|水淹七军)$/;
const benefit=/^(桃|桃园结义|五谷丰登|无中生有|铁索连环)$/;
const assist=/^(青囊|护驾|激将|遗计|慷忾|急救|仁德|缔盟|节命|举荐|明策|放逐|天义|救援)$/;
export const D=24,E=16;
export function features(b:Board,seat:number){
  const ps=b.players,lord=ps.findIndex(p=>p.role==='主公');
  if(ps.length!==8||lord<0||!ps[seat]?.role||!b.roleCounts||
     ['主公','忠臣','反贼','内奸'].some((r,i)=>(b.roleCounts as Record<string,number>)[r]!==[1,2,4,1][i]))
    throw Error('Eight-seat identity view and own role required');
  const rot=(i:number)=>(8+i-lord)%8;
  const vis=new Int32Array(8),hero=new Int32Array(8);
  const x=new Float32Array(8*D),edge=new Float32Array(64*E);
  for(const p of ps){
    const i=rot(p.seat),n=D*i;
    // Explicitly ignore any extra role supplied for another living player.
    const shown=p.seat===seat||p.seat===lord||!p.alive||!!b.winner;
    vis[i]=shown?(roleToIndex.get(p.role??'')??-1)+1:0;
    if(shown&&!vis[i])throw Error('Missing public identity');
    hero[i]=heroToId.get(p.hero)??0;
    x[n+vis[i]]=1;
    x[n+5]=Number(p.seat===seat);
    x[n+6]=Number(p.alive);
    x[n+7]=p.hp/5;
    x[n+8]=p.maxHp/5;
    x[n+9]=p.handCount/7;
    const compressed=p as typeof p&{equipCount?:number,judgeCount?:number};
    x[n+10]=(p.equip?.length??compressed.equipCount??0)/3;
    x[n+11]=(p.judge?.length??compressed.judgeCount??0)/2;
    x[n+12]=Number(!!p.chained);
    x[n+13]=Number(!!p.flipped);
    x[n+14]=Math.min(b.round,5)/3;
    x[n+15]=Number(p.faction===ps[lord].faction);
    x[n+16]=Number(p.seat===b.active);
    x[n+17]=Math.min(i,8-i)/4;
    x[n+18]=i/7;
  }
  const plays=new Map<number,string>();
  const last:Array<number>=Array(64).fill(-10000);
  const evs=b.events.slice(-128);
  for(let k=0;k<evs.length;k++){
    const e=evs[k],card=e.type==='card',start=card&&e.stage==='start';
    const single=e.to??(e.targets?.length===1?e.targets[0]:undefined);
    if(start&&e.playId!=null)plays.set(e.playId,e.label);
    if(e.type==='draw'&&single!=null)x[D*rot(single)+19]+=(e.amount??1)/6;
    if(e.from==null)continue;
    const a=rot(e.from),n=D*a;
    if(start)x[n+20]+=.25;
    if(e.type==='skill')x[n+21]+=.25;
    if(card&&e.stage==='response')x[n+22]+=.25;
    if(start&&/^(南蛮入侵|万箭齐发)$/.test(e.label))x[n+23]++;
    const targets=start&&e.targets?.length?e.targets:single!=null?[single]:[];
    for(const dst of targets){
      const j=rot(dst);
      if(a===j)continue;
      const pos=8*a+j,off=pos*E;
      const ago=evs.length-1-k;
      let help=false,harm=false;
      if(start&&harmful.test(e.label)){
        edge[off+(/^(乐不思蜀|兵粮寸断)$/.test(e.label)?1:0)]++;
        harm=true;
      }
      if(e.type==='damage'){
        const splash=e.chainOrigin!=null||/^(南蛮入侵|万箭齐发)$/.test(e.label);
        edge[off+(splash?2:4)]+=e.amount??1;
        if(!splash)harm=true;
      }
      if(e.type==='heal'||(start&&e.label==='桃')){
        edge[off+3]++;help=true;
      }
      if(e.type==='skill'){
        if(assist.test(e.label)){edge[off+5]++;help=true;}
        else edge[off+6]++;
      }
      if(e.stage==='counter'){
        const spell=plays.get(e.playId??-1);
        if(spell){
          const pro=benefit.test(spell)===((e.counterDepth??1)%2===0);
          edge[off+(pro?7:8)]++;
          if(pro)help=true;else harm=true;
        }else edge[off+15]++;
      }
      if(card&&e.stage==='response')edge[off+9]++;
      if(start&&benefit.test(e.label))edge[off+10]++;
      if(!help&&!harm)continue;
      edge[off+11]++;
      edge[off+(harm?12:13)]+=1/(1+ago/24);
      if(k-last[8*j+a]<19)edge[off+14]++;
      last[pos]=k;
    }
  }
  for(let i=0;i<edge.length;i++)if(edge[i]>1)edge[i]=Math.sqrt(edge[i]);
  return {lord,observer:rot(seat),vis,hero,x,edge};
}

