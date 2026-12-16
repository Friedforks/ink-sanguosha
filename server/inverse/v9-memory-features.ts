/** A seat-local ledger consumes only newly observed public events.
 * Gaps stay missing. Duplicate menus never count an event twice. */
import type {Board} from './v8-belief-features';
export const EDGE=24,NODE=10;
const hit=/^(杀|雷杀|火杀|决斗|火攻|水淹七军)$/;
const control=/^(过河拆桥|顺手牵羊|借刀杀人)$/;
const aid=/^(护驾|激将|仁德|急救|遗计|慷忾|节命|青囊|举荐|明策|救援)$/;
const boon=/^(桃|无中生有|桃园结义|五谷丰登)$/;
const aoe=/^(南蛮入侵|万箭齐发)$/;
const delay=/^(兵粮寸断|乐不思蜀)$/;
const compact=(v:number)=>Math.sign(v)*Math.sqrt(Math.min(Math.abs(v),16));
export class Ledger {
  private seen=-1;
  private readonly links=new Float32Array(EDGE*64);
  private readonly person=new Float32Array(NODE*8);
  private readonly sign=new Int8Array(64);
  private readonly against=new Int32Array(64).fill(-9999);
  private readonly focus=new Int8Array(8).fill(-1);
  private readonly shield=new Int8Array(8);
  private readonly plays=new Map<number,string>();
  observed=0;
  save(){
    const links:number[]=[]
    for(let i=0;i<this.links.length;i++)if(this.links[i])links.push(i,this.links[i])
    return {seen:this.seen,observed:this.observed,links,person:Array.from(this.person),
      sign:Array.from(this.sign),against:Array.from(this.against),focus:Array.from(this.focus),
      shield:Array.from(this.shield),plays:[...this.plays]}
  }
  static restore(v?:ReturnType<Ledger['save']>){
    const o=new Ledger()
    if(v){
      o.seen=v.seen;o.observed=v.observed
      for(let i=0;i<v.links.length;i+=2)o.links[v.links[i]]=v.links[i+1]
      o.person.set(v.person);o.sign.set(v.sign);o.against.set(v.against)
      o.focus.set(v.focus);o.shield.set(v.shield)
      for(const [k,s]of v.plays)o.plays.set(k,s)
    }
    return o
  }
  update(b:Board){
    const ps=b.players;
    const lord=ps.findIndex(p=>p.role==='主公');
    if(ps.length!==8||lord<0)throw Error('Missing public lord');
    if(!b.events.length||b.events[b.events.length-1].seq<=this.seen)return;
    const rot=(i:number)=>(i+8-lord)%8;
    const living=ps.filter(p=>p.alive).map(p=>rot(p.seat));
    const deaths=8-living.length;
    const rebels=4-ps.filter(p=>!p.alive&&p.role==='反贼').length;
    const loyal=2-ps.filter(p=>!p.alive&&p.role==='忠臣').length;
    const danger=ps[lord].hp<=2;
    for(const e of b.events){
      if(e.seq<=this.seen)continue;
      this.seen=e.seq;this.observed++;
      const start=e.type==='card'&&e.stage==='start';
      if(start&&e.playId!=null)this.plays.set(e.playId,e.label);
      if(e.type==='draw'&&e.to!=null)this.person[rot(e.to)*NODE+8]+=(e.amount??1)*.25;
      if(e.from==null)continue;
      const a=rot(e.from),at=a*NODE;
      if(start&&aoe.test(e.label))this.person[at+(danger?3:4)]++;
      if(start)this.person[at+9]+=.25;
      const targets=start&&e.targets?.length?e.targets:e.to!=null?[e.to]:[];
      for(const target of targets){
        const j=rot(target);
        if(a===j)continue;
        const ij=8*a+j,ji=8*j+a,off=ij*EDGE;
        const links=this.links;
        let intent=0;
        if(start){
          if(hit.test(e.label)){links[off]++;intent=-1;}
          else if(control.test(e.label)){links[off+1]++;intent=-1;}
          else if(delay.test(e.label)){links[off+2]++;intent=-1;}
          else if(e.label==='铁索连环')links[off+11]++;
          else if(e.label==='桃'){links[off+5]++;intent=1;}
        }else if(e.type==='damage'){
          if(e.chainOrigin!=null||aoe.test(e.label))links[off+3]+=e.amount??1;
          else {links[off+4]+=e.amount??1;if(!e.playId)intent=-1;}
        }else if(e.type==='heal'){
          links[off+5]++;intent=1;
        }else if(e.type==='skill'){
          if(aid.test(e.label)){links[off+6]++;intent=1;}
          else links[off+10]++;
        }else if(e.stage==='counter'){
          const name=this.plays.get(e.playId??-1);
          if(name){
            const protect=boon.test(name)===((e.counterDepth??1)%2===0);
            links[off+(protect?7:8)]++;
            intent=protect?1:-1;
          }else links[off+9]++;
        }
        if(!intent)continue;
        if(this.sign[ij]&&this.sign[ij]!==intent)links[off+19]++;
        this.sign[ij]=intent;
        if(j===0&&intent>0)this.person[at+5]++;
        if(intent>0)continue;
        this.person[at]++;
        if(j===0)this.person[at+1]++;
        // A hostile choice away from a nearby Lord is public evidence.
        const distance=Math.abs(living.indexOf(a)-living.indexOf(0));
        if(a&&j&&Math.min(distance,living.length-distance)<=1)this.person[at+2]++;
        if(this.focus[a]===j)links[off+20]++;
        else if(this.focus[a]>=0)this.person[at+7]++;
        this.focus[a]=j;
        if(e.seq-this.against[ji]<42)links[off+21]++;
        this.against[ij]=e.seq;
        if(this.sign[ji]>0)links[off+12]++;
        links[off+(b.round<=2?13:14)]++;
        if(deaths>=2)links[off+15]++;
        if(danger)links[off+16]++;
        links[off+(rebels>loyal?17:18)]++;
        // Switch from punishing the Lord's attackers to targeting the Lord,
        // or the reverse, without assigning anyone a hidden identity.
        const side=j===0?-1:this.against[j*8]>=0?1:0;
        if(side&&this.shield[a]&&side!==this.shield[a])this.person[at+6]++;
        if(side)this.shield[a]=side;
        if(a&&j&&side>0)links[off+22]++;
        if(this.against[ij]>=0&&this.against[ji]>=0)links[off+23]++;
      }
    }
  }
  snapshot(){
    return {history:this.links.map(compact),intent:this.person.map(compact)};
  }
}

