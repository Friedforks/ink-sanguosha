/** Inverse draft model. Integrate over unobserved alternative heroes and a latent
 * table of pickers. Uses public heroes, public Lord, seat and known catalog only. */
import weightData from './weights/v10/spy-rank.json';
import {score} from './v9-draft';
import {oldRank} from './v10-oldrank';
import {heroesForRuleset} from '../../game/catalog';
import type {Board} from './v8-belief-features';
const spy=weightData as Record<string, number>;
const heroes=heroesForRuleset('all').map(h=>h.name);
const ranks=new Map<string,Map<string,number>>();
/** P(observed winner | preferred role) / P(observed winner | uniform).
 * Conditional on the winner being offered, choose two different alternatives
 * without replacement. Random menu ordering breaks k-way ties uniformly. */
export function density(pool:string[],values:number[]){
  const bins=new Map<number,number>();
  for(const v of values)bins.set(v,1+(bins.get(v)??0));
  const mass=new Map<number,number>();
  let less=0;
  const n=values.length;
  for(const v of Array.from(bins.keys()).sort((a,b)=>a-b)){
    const t=bins.get(v)!-1;
    const win=(less*(less-1)+less*t+t*(t-1)/3)/((n-1)*(n-2));
    mass.set(v,win*3);
    less+=t+1;
  }
  return new Map(pool.map((h,i)=>[h,mass.get(values[i])!]));
}
const role=['主公','忠臣','反贼','内奸'];
function evidence(p:Board['players'][number],lord:Board['players'][number],off:number,r:number){
  function lookup(mode:number){
    const code=[lord.hero,lord.faction,mode,r,mode&&r!==3?off:0].join('/');
    let table=ranks.get(code);
    if(!table){
      const pool=heroes.filter(h=>h!==lord.hero);
      table=density(pool,pool.map(h=>!mode?oldRank(h,role[r],lord):r===3?(spy[h]??0):score(role[r],h,lord.hero,off)));
      ranks.set(code,table);
    }
    return table.get(p.hero)??1;
  }
  const classic=lookup(0),modern=lookup(1),legacy=r===3?modern:classic;
  // The original network saw a mixture of random, roster and early retained selectors.
  // Approximate its prior explicitly; keep a small tail for unmodelled styles.
  const train=.4+.3*classic+.3*legacy;
  return [.055+.945*modern,.06+.48*modern+.46*legacy,.08+.92*legacy,1,.1+.9*classic].map(u=>Math.log(u/train));
}
type Cache={terms:number[][][],answers:WeakMap<number[],number>,s:number};
const history=new WeakMap<object,Cache>();
export function adjustment(b:Board,s:number,ledger:object,lord:number,roles:number[]){
  let rec=history.get(ledger);
  if(!rec){
    const terms=roles.map((_,i)=>[[],...[1,2,3].map(r=>i&&((i+lord)%8)!==s?evidence(b.players[(i+lord)%8],b.players[lord],i,r):[])]);
    rec={terms,answers:new WeakMap(),s};history.set(ledger,rec);
  }
  if(rec.s!==s)throw Error('Cannot use another seat’s public history');
  const cached=rec.answers.get(roles);
  if(cached!=null)return cached;
  const logit=[0,0,0,0,0];
  for(let i=1;i<8;i++){
    const x=rec.terms[i][roles[i]];
    for(let j=0;j<x.length;j++)logit[j]+=x[j];
  }
  const [v,m,w,u,o]=logit.map(Math.exp);
  const result=.93*Math.log(.47*v+.25*m+.10*w+.13*u+.05*o);
  rec.answers.set(roles,result);
  return result;
}

export function saveTerms(ledger:object){return history.get(ledger)?.terms}
export function loadTerms(ledger:object,s:number,terms?:number[][][]){
  if(terms)history.set(ledger,{s,terms,answers:new WeakMap()})
}
