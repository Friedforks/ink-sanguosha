/**
 * Stateless skill-window policy. Inputs are the acting player's view and
 * getDecision menu. No Game, task continuation, random seed or other hand.
 * Scores compare legal alternatives locally. They are not win probabilities.
 */
import {cardMeta,heroesForRuleset} from '../../game/catalog';
import type {getDecision,view} from '../../game/engine';

type Board=ReturnType<typeof view>;
type Menu=NonNullable<ReturnType<typeof getDecision>>;
type Opt=Menu['options'][number];
type Player=Board['players'][number];
type Face={name:string,suit:string,rank:number};
type Advice={skill:string,kind:string,id:string};

const printed=new Map(heroesForRuleset('all').map(h=>[h.name,new Set(h.skills.map(s=>s.name))]));
const has=(p:Player,s:string)=>!p.silenced&&!p.disabledSkills?.includes(s)&&
  (printed.get(p.hero)?.has(s)||!!p.extraSkills?.includes(s));
const wears=(p:Player,s:string)=>p.equip.some(c=>c.name===s);
const slash=(s:string)=>/^(火|雷)?杀$/.test(s);
const RED=(s:string)=>s==='红桃'||s==='方块';
const value:Record<string,number>={桃:11,无中生有:10,无懈可击:9,闪:8,酒:7,顺手牵羊:8,乐不思蜀:8,过河拆桥:7,兵粮寸断:6,闪电:1,诸葛连弩:7,八卦阵:8,仁王盾:8,白银狮子:7,火杀:5,雷杀:5};
const val=(name:string)=>value[name]??4;
function face(label:string):Face|undefined{
  const m=/([^\s·（]+)（(红桃|方块|黑桃|梅花)([A2-9JQK]|10)）/.exec(label);
  return m?{name:m[1],suit:m[2],rank:({A:1,J:11,Q:12,K:13} as Record<string,number>)[m[3]]??+m[3]}:undefined;
}
// Positive iff favourable to the judged seat. Rules mirror reveals.ts.
function judge(title:string,c:Face,p:Player):number{
  const s=c.suit==='黑桃'&&has(p,'红颜')?'红桃':c.suit;
  switch(title){
    case '乐不思蜀':return s==='红桃'?5:-5;
    case '兵粮寸断':return s==='梅花'?4:-4;
    case '闪电':return s==='黑桃'&&c.rank>=2&&c.rank<=9?-9:9;
    case '武魂':return ['桃','桃园结义'].includes(c.name)?12:-12;
    case '雷击':return s==='黑桃'?-7:7;
    case '铁骑':case '八阵':case '八卦阵':return RED(s)?3:-3;
    case '秘计':case '洛神':return RED(s)?-3:3;
    case '屯田':case '刚烈':case '潜袭':return s==='红桃'?-2:2;
    default:return 0;
  }
}
function best(xs:Opt[],f:(o:Opt)=>number){
  let top:Opt|undefined,score=-Infinity;
  for(const x of xs){const v=f(x);if(v>score){top=x;score=v;}}
  return {top,score};
}
export function skillAdvice(b:Board,d:Menu,base:string,rel:number[]):Advice|undefined {
  const {options:o,prompt:t,seat:s}=d;
  if(o.length<2||b.phase==='选将'||b.winner||!b.roleCounts)return;
  const ps=b.players,me=ps[s],hand=me.hand;
  if(!hand||rel.length!==ps.length)return;
  const at=(id:string)=>o.find(x=>x.id===id);
  const skip=at('done')??at('pass')??at('cancel')??at('keep');
  const pick=(skill:string,kind:string,x?:Opt):Advice|undefined=>x?{skill,kind,id:x.id}:undefined;
  const r=(p:Player)=>p.seat===s?1:rel[p.seat];
  const others=ps.filter(p=>p.alive&&p!==me);
  const lord=ps.find(p=>p.role==='主公');
  const urgent=(p:Player)=>p===lord&&p.hp<=2?4:p.hp<=1?2:0;
  const help=(p:Player)=>r(p)*(3+urgent(p)+Math.max(0,3-p.handCount)*.65+
      Number(has(p,'急救')||has(p,'制衡')||has(p,'咆哮')))-(!p.handCount&&has(p,'空城')?8:0);
  const risk=(p:Player)=>-r(p)*(3+urgent(p)+Number(p===lord)*2+Number(!p.handCount))
    -(p.hp>1&&['归心','遗计','节命','奸雄'].some(k=>has(p,k))?1.3:0);
  const tgt=b.resolution?.phase==='resolving'&&b.resolution.currentTarget!=null?ps[b.resolution.currentTarget]:undefined;
  const mine=(x:Opt)=>{
    const id=Number(x.id.split(':')[1]);
    return hand.find(c=>c.id===id)??me.equip.find(c=>c.id===id);
  };
  const cost=(x:Opt)=>{
    const c=mine(x);
    if(!c)return 7;
    let v=val(c.name);
    if(me.equip.includes(c)){
      if(c.name==='白银狮子'&&me.hp<me.maxHp)return -3;
      v+=has(me,'枭姬')||has(me,'旋风')?-6:1;
    }
    if(c.name==='闪'&&hand.filter(h=>h.name==='闪').length>1)v-=3;
    if(c.name==='酒'&&me.hp<=1)v+=2;
    if(RED(c.suit)&&has(me,'急救'))v=Math.max(v,7);
    if(c.suit==='黑桃'&&has(me,'鬼道')&&has(me,'雷击'))v=Math.max(v,7);
    return v;
  };
  const cards=o.filter(x=>/^(card|add|qiaobian|liuli|axe|spear):/.test(x.id));
  const cheap=()=>best(cards,x=>-cost(x)).top;
  const skill=t.split(/[ ·：]/)[0];
  const targets=o.filter(x=>x.targetSeat!=null);
  const choose=(fn:(p:Player)=>number,min=.55)=>{
    const {top,score}=best(targets,x=>fn(ps[x.targetSeat!]));
    return pick(skill,'目标',score>=min?top:skip??top);
  };
  const invoke=(name:string,on:boolean)=>pick(name,'时机',at(on?'invoke':'pass'));
  if(at('end')){
    // Leave scheduling to the controller. Only veto costly activations it
    // actually proposed; select a legal low-risk alternative, never a retry.
    if(!base.startsWith('skill:'))return;
    const name=base.slice(6);
    const ally=others.some(p=>help(p)>.65);
    const veto=(name==='强袭'&&me.hp<=1&&!hand.concat(me.equip).some(c=>cardMeta[c.name]?.type==='武器'))||
      (name==='苦肉'&&me.hp<=2)||(name==='神愤'&&lord&&lord!==me&&r(lord)>0&&lord.hp<=1)||
      (name==='黄天'&&lord&&r(lord)<0)||
      (name==='仁德'&&!ally)||(name==='结姻'&&!others.some(p=>p.gender==='男'&&r(p)>.15&&p.hp<p.maxHp))||
      (name==='乱武'&&lord&&r(lord)>0&&lord.hp<=1)||
      (name==='青囊'&&!ps.some(p=>p.alive&&r(p)>.1&&p.hp<p.maxHp));
    if(!veto)return;
    const safe=o.find(x=>x.id.startsWith('card:')&&['无中生有','桃'].includes(mine(x)?.name??''));
    // If another playable action exists, allow the baseline's own bookkeeping
    // to try it after a cancellation rather than ending the turn prematurely.
    return pick(name,'时机',safe??(o.length===2?at('end'):undefined));
  }
  if(/^(鬼才|鬼道) ·|是否发动贞烈/.test(t)){
    const row=b.reveals.at(-1);
    if(!row||row.seat==null||!['judge','replace'].includes(row.step))return;
    const current=row.cards.at(-1),p=ps[row.seat];
    if(!current)return;
    const prev=judge(row.title,current,p);
    if(t.includes('贞烈'))return prev?invoke('贞烈',prev<0):undefined;
    if(!prev)return pick(skill,'改判',skip);
    const score=(c:Face)=>judge(row.title,c,p)*r(p);
    const {top,score:gain}=best(cards,x=>{
      const c=mine(x);
      if(!c)return -Infinity;
      return score(c)-score(current)-.29*cost(x)+(skill==='鬼道'?.24*val(current.name):0);
    });
    return pick(skill,'改判',gain>.7?top:skip);
  }
  if(t.startsWith('观星 ·')||t.startsWith('恂恂 · 选择堆顶')){
    const stars=skill==='观星';
    const opts=stars?o.filter(x=>x.id.startsWith('top:')):cards;
    const pos=Math.min(5,others.length+1)-opts.length;
    const delayed=stars?me.judge[me.judge.length-1-pos]:undefined;
    return pick(skill,'牌序',best(opts,x=>{
      const c=face(x.label);
      return !c?0:delayed?judge(delayed.name,c,me)*10-val(c.name):val(c.name);
    }).top);
  }
  if(t.startsWith('涉猎 ·')||t.startsWith('节钺 · 保留')||t.startsWith('攻心 · 对方的手牌')){
    return pick(skill,'取牌',best(cards,x=>val(face(x.label)?.name??'')).top);
  }
  if(t.startsWith('魄袭 · 查看')){
    // Only the faces explicitly shown in this legal menu. A previously
    // chosen suit disappears from subsequent menus. Preserve emergency stock.
    const {top,score}=best(cards,x=>x.label.startsWith('对方的牌')?
      15+val(face(x.label)?.name??''):-cost(x));
    return pick(skill,'拆牌',score>=-6?top:skip);
  }
  if(t.startsWith('归心 · 从其他')){
    const loot=others.filter(p=>p.handCount+p.equip.length+p.judge.length>0&&r(p)<.2).length;
    return invoke('归心',!!me.flipped||loot>=2||me.hp<=1||others.length>=4);
  }
  if(t.startsWith('归心 · 从')){
    const who=others.find(p=>t==='归心 · 从'+p.name+'的牌区获得一张牌');
    if(!who)return;
    return pick(skill,'拆牌',best(o,x=>{
      if(x.id==='hand')return 5;
      const id=+x.id.split(':')[1],j=who.judge.find(c=>c.id===id),c=who.equip.find(c=>c.id===id);
      if(j)return j.name==='闪电'?3:5+10*r(who);
      if(c?.name==='白银狮子'&&who.hp<who.maxHp)return 5+7*r(who);
      return c?val(c.name)-4*r(who):0;
    }).top);
  }
  if(t.includes('发动慷忾')&&tgt)return invoke('慷忾',r(tgt)>.08);
  if(t.startsWith('慷忾 · 选牌')){
    const e=b.events.slice(-5).reverse().find(e=>e.label==='慷忾'&&e.from===s);
    const to=e?.to!=null?ps[e.to]:tgt;
    if(to&&r(to)>.1)return pick(skill,'支援',best(cards,x=>{
      const c=mine(x);
      if(!c)return -100;
      return (c.name==='闪'?17:cardMeta[c.name]?.type==='防具'&&!to.equip.some(a=>cardMeta[a.name]?.type==='防具')?11:
        c.name==='桃'&&to.hp<=1?14:0)-cost(x)*.7;
    }).top);
  }
  if(t.startsWith('补益 ·')){
    if(at('hand')){
      const dying=others.filter(p=>p.hp<=0);
      if(dying.length===1)return pick(skill,'救援',r(dying[0])>.05?at('hand'):skip);
    }else if(me.hp<=0){
      const good=cards.filter(x=>{const c=mine(x);return c&&cardMeta[c.name]?.type!=='基本';});
      return pick(skill,'救援',best(good,x=>-cost(x)).top??skip);
    }
  }
  if(t.startsWith('奋威 ·')&&targets.length){
    const play=b.resolution?.phase==='resolving'?b.resolution.name:b.lastPlay?.name;
    if(play==='南蛮入侵'||play==='万箭齐发')return choose(p=>wears(p,'藤甲')?-9:help(p)+Number(has(p,'空城')&&!p.handCount)*8);
    if(play==='五谷丰登'||play==='桃园结义')return choose(p=>play==='桃园结义'&&p.hp>=p.maxHp?-9:-3*r(p));
    return pick(skill,'时机',skip);
  }
  if(t.startsWith('颂威 ·')&&lord)return invoke('颂威',r(lord)>0);
  if(t.startsWith('琴音 ·')){
    const team=ps.filter(p=>p.alive);
    return pick(skill,'时机',best(o,x=>x.id==='pass'?.25:team.reduce((a,p)=>{
      const heal=x.id==='heal';
      if(heal&&p.hp===p.maxHp)return a;
      return a+r(p)*(heal?1:-1)*(1+urgent(p)+(!heal&&p.hp===1&&(p===lord||p===me)?14:0));
    },0)).top);
  }
  if(t.includes('是否发动刚烈')||t.includes('是否发动忘隙')||t.startsWith('反馈 ·')){
    const hit=b.events.slice(-10).reverse().find(e=>e.type==='damage'&&(e.to===s||e.from===s));
    const other=hit?.to===s?hit.from:hit?.to;
    if(other!=null){
      if(t.includes('刚烈'))return invoke('刚烈',rel[other]<.15);
      if(t.includes('忘隙'))return invoke('忘隙',rel[other]>.1||me.hp===1&&me.handCount<2);
      if(rel[other]>.3)return pick(skill,'时机',skip);
    }
  }
  if(t.startsWith('好施 · 摸四张')){
    const min=Math.min(...others.map(p=>p.handCount));
    return invoke('好施',hand.length<=1||others.some(p=>p.handCount===min&&help(p)>.7));
  }
  if(t.startsWith('将驰 ·'))return pick(skill,'时机',at(hand.filter(c=>slash(c.name)).length>=2?'less':'more'));
  if(t.startsWith('再起 ·'))return invoke(skill,me.maxHp-me.hp>=2);
  if(t.startsWith('崩坏 ·'))return pick(skill,'代价',at(me.hp<me.maxHp||me.hp<=2?'max':'hp'));
  if(t.startsWith('刚烈 · 选择结算'))return pick(skill,'代价',at(me.hp<=2||hand.length>=4?'discard':'damage'));
  if(t.startsWith('反间 · 选择结算'))return pick(skill,'代价',at(me.hp<=2||hand.length<=4?'show':'lose'));
  if(t.startsWith('节钺 · 选择保留')){
    const loss=Math.max(0,hand.length-1)+Math.max(0,me.equip.length-1);
    return pick(skill,'配合',at(rel[b.active]>.15||loss>=3?'draw':'retain'));
  }
  if(t.startsWith('疬火 ·'))return pick(skill,'代价',at('normal'));
  if(t.startsWith('诛害 ·')&&rel[b.active]>.05)return pick(skill,'时机',skip);
  if(t.startsWith('悲歌 ·')){
    const hit=b.events.slice(-12).reverse().find(e=>e.type==='damage');
    if(hit?.to!=null&&rel[hit.to]<.05)return pick(skill,'时机',skip);
  }
  if(t.startsWith('铁骑 · 弃')){
    const jink=hand.filter(c=>c.name==='闪').length;
    const ok=cards.filter(x=>jink>Number(mine(x)?.name==='闪')||wears(me,'八卦阵'));
    return pick(skill,'代价',best(ok,x=>-cost(x)).top??skip);
  }
  if(t.startsWith('破军 ·')){
    if(tgt&&r(tgt)>.15)return pick(skill,'时机',skip);
    const armor=o.find(x=>/八卦阵|仁王盾|藤甲/.test(x.label));
    return pick(skill,'拆牌',armor??at('hand')??cards[0]??skip);
  }
  if(t.startsWith('强袭 · 选择代价'))return pick(skill,'代价',cheap()??(me.hp<=2?skip:at('lose')));
  if(t.startsWith('进入')&&cards.some(x=>x.id.startsWith('qiaobian:'))){
    const take=t.includes('判定')?me.judge.length>0:t.includes('弃牌')?hand.length>me.hp+1:
        t.includes('摸牌')?others.filter(p=>p.handCount>0&&r(p)<-.1).length>=2:false;
    return pick('巧变','时机',take?cheap():skip);
  }
  if(at('fangquan'))return pick('放权','时机',at(hand.length>0&&hand.length<4&&others.some(p=>r(p)>.45&&!p.flipped)?'fangquan':'pass'));
  if(t.startsWith('龙魂 ·')&&at('done')){
    const extra=t.includes('火杀')||t.includes('桃')&&ps.some(p=>p.alive&&p.hp<0&&r(p)>.1);
    const c=cheap();
    return pick(skill,'代价',extra&&c&&cost(c)<=6?c:at('done'));
  }
  if(t.startsWith('英魂 ·')&&at('draw-many')){
    const who=others.find(p=>t==='英魂 · 选择'+p.name+'执行的效果');
    if(who)return pick(skill,'配合',at(r(who)>0?'draw-many':'discard-many'));
  }
  if(/^(自立|志继|耀武) ·/.test(t)&&at('heal'))return pick(skill,'恢复',at(me.hp<me.maxHp&&me.hp<=2?'heal':'draw'));
  if(skill==='明策'&&at('slash')){
    const to=ps.find(p=>at('slash')!.label==='向'+p.name+'用杀');
    return pick(skill,'配合',at(to&&risk(to)>2&&!wears(to,'藤甲')?'slash':'draw'));
  }
  if(targets.length){
    if(skill==='明策')return choose(skip?help:risk);
    if(skill==='缔盟'||skill==='甘露'||skill==='安恤'){
      // Two-stage menus expose no hidden continuation. Recompute the same
      // joint optimum; the chosen first seat is absent on the second menu.
      let pair:Player[]=[],high=.15;
      const equip=(p:Player)=>p.equip.reduce((a,c)=>a+val(c.name)/6,0);
      const alive=skill==='甘露'?ps.filter(p=>p.alive):others;
      for(const a of alive)for(const z of alive){
        const diff=a.handCount-z.handCount;
        if(a===z)continue;
        let q:number;
        if(skill==='甘露'){
          if(Math.abs(a.equip.length-z.equip.length)>me.maxHp-me.hp&&
              !(me.hero==='界吴国太'&&(a===me||z===me)))continue;
          q=(r(z)-r(a))*(equip(a)-equip(z));
          for(const p of [a,z]){
            if(wears(p,'白银狮子')&&p.hp<p.maxHp)q+=r(p)*1.6;
            if(has(p,'枭姬')||has(p,'旋风'))q+=r(p)*p.equip.length*1.4;
          }
        }else{
          if(diff<=0)continue;
          if(skill==='缔盟'&&diff>hand.length+me.equip.length)continue;
          q=skill==='安恤'?r(z)-r(a)+Number(diff===2)*.7:
            (r(z)-r(a)-.62)*diff-.75*Math.max(0,diff-hand.filter(c=>val(c.name)<8).length);
          if(has(z,'空城')&&!z.handCount)q-=2;
        }
        if(q>high){high=q;pair=[a,z];}
      }
      const next=pair.map(p=>targets.find(x=>x.targetSeat===p.seat)).find(Boolean);
      return pick(skill,'双目标',next??skip);
    }
    if(skill==='青囊'||skill==='结姻')return choose(p=>r(p)*(4+urgent(p)+.3*(p.maxHp-p.hp)));
    if(skill==='节命')return choose(p=>r(p)*Math.max(0,Math.min(p.maxHp,5)-p.handCount)*(1+.22*urgent(p)));
    if(skill==='镇骨')return choose(p=>r(p)*(hand.length-p.handCount));
    if(skill==='颂词')return choose(p=>r(p)*(p.handCount<p.hp?3:-3));
    if(skill==='放逐')return choose(p=>r(p)*(p.flipped?6:me.maxHp-me.hp-3.7));
    if(skill==='英魂')return choose(p=>me.hp+1===me.maxHp?help(p):Math.max(help(p),-r(p)*Math.min(4,p.handCount+p.equip.length+1)));
    if(skill==='国色')return choose(p=>r(p)*(p.judge.some(c=>c.name==='乐不思蜀')?4:-4));
    if(skill==='节钺'&&me.hero==='界于禁')return choose(p=>r(p)>.15?help(p):-r(p)*(p.handCount+p.equip.length-3));
    if(skill==='放权')return choose(p=>p.flipped?-8:r(p)*(3+Math.min(4,p.handCount)+Number(has(p,'制衡')||has(p,'咆哮'))*2));
    if(skill==='劫营')return choose(p=>-r(p)*(2+Math.min(6,p.handCount)+.7*p.hp)-Number(has(p,'咆哮')||has(p,'制衡')));
    if(skill==='魄袭')return choose(p=>-r(p)*(3+p.handCount+urgent(p)));
    if(skill==='仁德'&&me.hp<me.maxHp&&targets.some(x=>help(ps[x.targetSeat!])>.8)){
      const add=o.filter(x=>x.id.startsWith('add:'));
      const c=best(add,x=>-cost(x)).top;
      if(hand.length-add.length===1&&c&&cost(c)<8)return pick(skill,'配合',c);
    }
    if(/^(好施|清俭|涯角|遗计|秘计|连营|仁德|荐降|荐言|直谏|从谏|解烦|追忆|举荐|大雾|遗礼)$/.test(skill))return choose(help);
    if(skill==='离间'&&t.includes('发起'))return choose(p=>-3*r(p)+Number(has(p,'无双'))*1.5+.25*p.handCount);
    if(skill==='神速'&&t.includes('跳过判定')&&!me.judge.length)return choose(risk,6);
    if(/^(流离|离间|雷击|神速|天香|狂风|散谣|武魂|强袭|诛害|挑衅|无前|摧克|业炎|绽火|旋风|笔伐)$/.test(skill))
      return choose(p=>risk(p)+(skill==='天香'?r(p)*(p.maxHp-p.hp):0));
  }
  if(cards.length){
    const low=cheap()!;
    if(/^(遗计|清俭|仁德) ·/.test(t)&&skip){
      const ally=Math.max(...others.map(help));
      if(ally<.75||cost(low)>=8&&ally<5)return pick(skill,'保留',skip);
    }
    if(skill==='制衡')return pick(skill,'代价',cost(low)>=7?skip:low);
    if(skill==='缔盟'&&cost(low)>=8&&at('cancel'))return pick(skill,'代价',at('cancel'));
    if(/^(青囊|遗计|清俭|好施|缔盟|神愤|明策|制衡|结姻|仁德|离间|苦肉|龙魂|安恤|成略|进趋|权计|反间|镇骨|颂词|悲歌|散谣|笔伐|丈八蛇矛|流离|强袭|放权|飞军|天香) ·|^流离：弃/.test(t))
      return pick(skill,'代价',low);
  }
  return;
}
export function skillChoice(b:Board,d:Menu,base:string,rel:number[]):string{
  return skillAdvice(b,d,base,rel)?.id??base;
}

