import {skillSourceId} from './shared'
import {reveal} from './reveals';
import {rememberLook} from './match-memory'
import { canSlash } from './cards';
import { kingdomSkills } from './kingdoms'
import {moveToHand, ask, discard, emit, label, log, opt, order, push, random, red, remove, skill, takeTop } from './shared';
import type { Game, Option, Task } from './types';

const activeSkills=['仁德','激将','制衡','苦肉','反间','结姻','青囊','离间'];
const once=['制衡','反间','结姻','青囊','离间'];
const benevolent=(g:Game,seat:number)=>!!g.players[seat].kingdom&&kingdomSkills(g.players[seat]).some(s=>s.skillId==='mobile:kingdoms:152:仁德')

function targets(g:Game,seat:number,s:string,chosen:number[]):number[]{
  return order(g,seat).filter(i=>{
    const p=g.players[i];
    if(chosen.includes(i))return false;
    switch(s){
      case '仁德':return i!==seat&&(!benevolent(g,seat)||!g.turn.kg24Recipients?.includes(i))
      case '激将':return canSlash(g,seat,i);
      case '结姻':return i!==seat&&p.gender==='男'&&p.hp<p.maxHp;
      case '青囊':return p.hp<p.maxHp;
      case '离间':return i!==seat&&p.gender==='男'&&(chosen.length>0||g.players[i].flags.mouFate==='success'||!skill(g,i,'空城')||p.hand.length>0);
      default:return i!==seat;
    }
  });
}

function physicals(g:Game,seat:number,s:string){
  const p=g.players[seat];
  return s==='制衡'||s==='离间'?[...p.hand,...p.equip]:p.hand;
}

export function generalOptions(g:Game,seat:number):Option[]{
  const p=g.players[seat];
  const replaced:Record<string,string>={界黄盖:'苦肉',界周瑜:'反间',界华佗:'青囊'};
  return activeSkills.filter(s=>s!==replaced[p.hero]&&skill(g,seat,s)&&(!once.includes(s)||!g.turn[s])).filter(s=>{
    if(p.kingdom&&g.edition==='mobile'&&s==='反间')return false
    if(s==='苦肉')return !p.kingdom||p.hp>0;
    const people=targets(g,seat,s,[]);
    if(s==='激将') return !g.turn.failedJijiang && people.length>0 && (g.turn.slashes<1||p.equip.some(id=>['诸葛连弩','元戎精械弩'].includes(g.cards[id].name)))
       && order(g,seat).some(i=>i!==seat&&g.players[i].faction==='蜀');
    if(s==='制衡')return physicals(g,seat,s).length>0;
    if(s==='离间')return physicals(g,seat,s).length>0&&people.some(i=>targets(g,seat,s,[i]).length);
    return people.length>0&&p.hand.length>=(s==='结姻'?2:1);
  }).map(s=>opt('skill:'+s,s,{k:'genBuild',seat,s,ids:[],chosen:[]}));
}

export function handleGeneral(g:Game,t:Task):boolean{
  const seat:number=t.seat, p=g.players[seat];
  switch(t.k){
    case 'genBuild':{
      const s:string=t.s,ids:number[]=t.ids,chosen:number[]=t.chosen;
      const min=s==='结姻'?2:['仁德','制衡','离间','青囊'].includes(s)?1:0;
      const max=s==='制衡'?Math.min(physicals(g,seat,s).length,p.kingdom&&g.edition!=='mobile'?p.maxHp:Infinity):min;
      const needed=s==='离间'?2:['制衡','苦肉'].includes(s)?0:1;
      if(!t.paid&&ids.length<max){
        const choices=physicals(g,seat,s).filter(id=>!ids.includes(id)).map(id=>
          opt('card:'+id,label(g,id),{...t,ids:[...ids,id]}));
        if(ids.length>=min)choices.unshift(opt('done','确定所选 '+ids.length+' 张牌',{...t,paid:true}));
        ask(g,seat,s+' · 选择'+(s==='仁德'?'赠送':'使用')+'的牌',[...choices,opt('cancel','取消')],{skill:s,selectedCards:ids});break;
      }
      if(chosen.length<needed){
        const candidates=targets(g,seat,s,chosen);
        const choices=candidates.filter(i=>s!=='离间'||chosen.length>0||targets(g,seat,s,[i]).length>0)
          .map(i=>opt('target:'+i,g.players[i].name+' · '+g.players[i].hero,{...t,paid:true,chosen:[...chosen,i]}));
        if(s==='仁德')for(const id of p.hand.filter(card=>!ids.includes(card)))
          choices.push(opt('add:'+id,'追加 '+label(g,id),{...t,paid:true,ids:[...ids,id]}));
        const prompt=s==='离间'?(chosen.length?'选择发起决斗的男性':'选择先打出杀的男性'):'选择目标';
        ask(g,seat,s+' · '+prompt,[...choices,opt('cancel','取消')],{skill:s,selectedCards:ids,selectedSeats:chosen});break;
      }
      const to=chosen[0];
      if(s==='仁德'&&benevolent(g,seat)){
        if(!targets(g,seat,s,[]).includes(to)||!ids.length||!ids.every(id=>p.hand.includes(id)))break
        const previous=g.turn.kg24GiftCount??0
        g.turn.kg24GiftCount=previous+ids.length
        ;(g.turn.kg24Recipients??=[]).push(to)
        emit(g,{type:'skill',from:seat,to,label:s,amount:ids.length})
        if(previous<2&&g.turn.kg24GiftCount>=2)push(g,{k:'kg24Rende',seat})
        for(const id of ids)moveToHand(g,to,id)
        break
      }
      if(s!=='激将')delete g.turn.failedJijiang;
      if(once.includes(s))g.turn[s]=true;
      emit(g,{type:'skill',from:seat,to,label:s,...(chosen.length>1?{targets:chosen}: {})});
      log(g,p.name+' 发动 '+s+(chosen.length?'，目标为 '+chosen.map(i=>g.players[i].name).join('、'):'')+'。');
      if(s==='仁德'){
        for(const id of ids){moveToHand(g,to,id);}
        const previous=g.turn.rende??0;
        g.turn.rende=previous+ids.length;
        const threshold=p.kingdom&&g.edition!=='mobile'?3:2;
        if(previous<threshold&&g.turn.rende>=threshold)push(g,{k:'heal',from:seat,to:seat,n:1});
      }else if(s==='反间'){
        ask(g,to,'反间 · 猜测牌的花色',['黑桃','红桃','梅花','方块'].map(suit=>
          opt('suit:'+suit,suit,{k:'guessSuit',seat,to,suit})),{skill:'反间'});
      }else if(s==='苦肉'){
        push(g,{k:'loseHp',to:seat,n:1},{k:'draw',seat,n:2});
      }else if(s==='激将'){
        push(g,{k:'lordAssist',seat,name:'杀',allies:order(g,g.active).filter(i=>i!==seat&&g.players[i].faction==='蜀'),
          success:[{k:'lordSlash',seat,to}],failure:[{k:'failedCall'}]});
      }else{
        const entire=s==='制衡'&&skillSourceId(g,seat,s)==='mobile:identity:235'&&p.hand.length>0&&p.hand.every(id=>ids.includes(id))
        const actions:Task[]=s==='制衡'?[{k:'draw',seat,n:ids.length+Number(entire)}]:
          s==='离间'?[{k:'duel',from:chosen[1],to,uncounterable:g.edition!=='mobile',startUse:true}]:
          s==='结姻'?[{k:'heal',from:seat,to:seat,n:1},{k:'heal',from:seat,to,n:1}]:[{k:'heal',from:seat,to,n:1}];
        push(g,...actions);
        for(const id of ids){discard(g,id);log(g,p.name+' 弃置 '+label(g,id)+'。');}
      }
      break;
    }
    case 'failedCall': g.turn.failedJijiang=true;break;
    case 'lordSlash':
      g.turn.slashes++;g.turn.usedSlashDuringPlay=true;
      push(g,{k:'slash',from:seat,to:t.to,card:t.responseCard,physicals:t.paid??[],black:t.responseBlack,name:'杀',nature:t.responseNature,countedSlash:true});break;
    case 'guessSuit':{
      const id=p.hand[Math.floor(random(g)*p.hand.length)];
      if(id===undefined)break;
      const suit=g.cards[id].suit;
      moveToHand(g,t.to,id);
      reveal(g,'show','反间',[id],{seat:t.to,note:'猜'+t.suit+(t.suit===suit?'，猜中':'，猜错')});
      log(g,g.players[t.to].name+' 猜 '+t.suit+'，展示 '+label(g,id)+'。');
      if(t.suit!==suit)push(g,{k:'damage',from:seat,to:t.to,n:1,name:'反间'});break;
    }
    case 'stargazeOffer':
      ask(g,seat,'是否发动观星？',[opt('invoke','观看牌堆顶',{k:'stargaze',seat}),opt('pass','放弃发动')],{skill:'观星'});break;
    case 'stargaze':{
      emit(g,{type:'skill',from:seat,label:'观星'});
      const ids:number[]=[];
      const alive=order(g,seat).length;
      const count=p.hero==='界诸葛亮'||p.flags.westStarGaze?(alive<4?3:5):Math.min(5,alive);
      for(let i=0;i<count;i++){const id=takeTop(g);if(id!==undefined){g.table.push(id);ids.push(id);}}
      rememberLook(g,seat,ids,'观星');
      push(g,{k:'arrange',seat,ids,top:[],bottom:[]});break;
    }
    case 'arrange':{
      const ids:number[]=t.ids,top:number[]=t.top,bottom:number[]=t.bottom;
      if(!ids.length){
        for(const id of [...top,...bottom]) remove(g,id);
        if((p.hero==='界诸葛亮'||p.flags.westStarGaze)&&!top.length&&bottom.length&&g.phase==='准备阶段')g.turn.gazeAgain=true;
        g.pile.unshift(...bottom.slice().reverse());g.pile.push(...top.slice().reverse());
        log(g,p.name+' 观星，'+top.length+' 张置于牌堆顶，'+bottom.length+' 张置于牌堆底。');break;
      }
      const choices=[opt('keep','其余依次置于顶',{...t,ids:[],top:[...top,...ids]})];
      for(const id of ids)for(const zone of ['top','bottom'] as const){
        choices.push(opt(zone+':'+id,(zone==='top'?'置顶 · ':'置底 · ')+label(g,id),
          {...t,ids:ids.filter(v=>v!==id),[zone]:[...t[zone],id]}));
      }
      ask(g,seat,'观星 · 按摸取先后排列，或将牌置底',choices,{skill:'观星'});break;
    }
    case 'luoshen':
      ask(g,seat,'是否发动洛神进行判定？',[opt('invoke','洛神 · 判定',{k:'skillEvent',seat,name:'洛神'},{k:'judge',seat,then:{k:'luoshenResult',seat}}),
        opt('pass','结束洛神',...(p.kingdom?[{k:'kgLuoshenEnd',seat}]:[]))],{skill:'洛神'});break;
    case 'luoshenResult':
      if(p.kingdom&&g.edition!=='mobile'){
        if(t.card!=null&&!red(g,t.card,seat)){
          if(g.table.includes(t.card)){remove(g,t.card);(p.flags.kgLuoshenReserve??=[]).push(t.card);}
          push(g,{k:'luoshen',seat});
        }else push(g,{k:'kgLuoshenEnd',seat});
        break;
      }
      if(t.card!=null&&!red(g,t.card,seat)&&g.table.includes(t.card)){moveToHand(g,seat,t.card);if(p.hero==='界甄姬')(g.turn.luoshenCards??=[]).push(t.card);push(g,{k:'luoshen',seat});}break;
    default:return false;
  }
  return true;
}
