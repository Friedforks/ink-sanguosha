import { inverseModel, inverseProvider, supportsInverse } from '../lib/inverse-model';
import { inverseModelRun, type InverseState } from './inverse';
import {getDecision,view,type Game} from "../game/engine";
import {ruleTransition,type Actor,type RuleSlot} from './rule-transition';
import {currentStargaze,humanDecision} from "../game/skill-ui";
import {validRuleset,type Ruleset} from '../game/catalog';
import {isCompetitive,roleCounts,savedGameMode,tableModes,validModeSize,type TableMode,type DraftMode} from '../game/room-rules';
import {fail,presets,endpointURL,seal,seatKeyScope,type ModelSeat,type ModelResult} from "./models";
import {DEFAULT_LOCAL_RL_URL,localEndpointURL} from "./local-rl";
import {defaultEffort,isEffort,knownEfforts,modelWaitMs} from "../lib/model-config";

import type {MatchMemory} from '../game/match-memory';
import type {ChatMessage} from '../lib/table-chat';
import {publicEmotes,type EmoteFeed} from './emotes'
import {publicChatMessages} from '../lib/public-speech';
import {ambientAfterDeal,chatStatuses,invalidateChat,type ChatJob} from './chat-queue';
import {chatMembers,sendChat,sendTeamChat,type ChatReceipt} from './chat';
import { fillModelSeats } from './fill-model-seats';
import { changeDeathWatch, deathWatchView, expireDeathWatches, type StoredDeathWatch } from './death-watch'

export interface Seat { chatGeneration?:string; kind:"empty"|"human"|"model"; name:string; owner:string; ai?:ModelSeat; trustee?:boolean; missedDecisions?:number; timeoutCount?:number; }
export interface Room {
 ruleJournal?:RuleSlot;
 // Saved privately per seat so reconnects and rule-worker handoffs preserve the observation.
 inverseState?: Record<number, InverseState>;
 seasonPool?:Game['seasonPool'];
 platformMatchId?:string;
 autoTurn?:{turn:number;seat:number;actions:number};
 // Decision IDs and D1 chunk positions must remain distinct across matches in the same room.
 replayFromStart?:boolean; matchNumber?:number; decisionBase?:number; historyBase?:number;
 emoteFeed?:EmoteFeed;
 deathWatch?:StoredDeathWatch[];
 chatJobs?:ChatJob[]; chatCursor?:number; nextChatAt?:Record<number,number>; chatAmbient?:'armed'|'done';
 chat?: ChatMessage[]; chatReceipts?:Record<string,ChatReceipt>; lobbyHistory?:MatchMemory;
 agentVision?:'seat'|'omniscient';
 edition?:import('../game/editions').Edition;
 ruleset?:Ruleset;
 mode?:TableMode;
 // Earlier rooms already used mode "identity" for lobbies with the 108-card deck.
 identityDeck?:'military';
 draftMode?:DraftMode;
 dualCommand?:boolean;
 teamChat?:Record<string,ChatMessage[]>;
 code:string; size:number; host:string; members:Record<string,string>; seats:Seat[];
 phase:"lobby"|"playing"|"ended"|"closed"; game:Game|null; paused:string|null; blocked:number|null;
 lease:{id:string;decision:string;until:number;deadline?:number;reply?:ModelResult}|null; retry:string|null; watch:number; notice:string;
 draftDeadline?:number;
 timer?:{id:string;expires:number;skillWindow?:string}|null;
}
export type Data=Record<string,unknown>;
export function str(value:unknown,max=48){return typeof value==="string"?value.trim().slice(0,max):"";}
export function integer(value:unknown,min:number,max:number,msg:string) {
 if(typeof value!=="number"||!Number.isInteger(value)||value<min||value>max)fail(msg);
 return value;
}
function blank():Seat{return {kind:"empty",name:"",owner:""};}
export const pure=(r:Room)=>r.seats.every(s=>s.kind==="model");
export function roomMode(r:Room):TableMode {
 if(r.game)return savedGameMode(r.game);
 if(r.mode&&r.mode!=='identity')return r.mode;
 return r.identityDeck==='military'?'identity':'standard';
}
export function makeRoom(code:string,uid:string,data:Data,now:number):Room {
 const name=str(data.name,24)||"房主";const mode=(data.mode??'identity') as TableMode;
 if(typeof mode!=='string'||!Object.hasOwn(tableModes,mode))fail('未知的对战玩法。');
 const size=integer(data.size,2,8,'请选择有效的牌桌人数。');
 if(!validModeSize(mode,size))fail('该玩法不支持所选人数。');
 const edition=mode==='team2v2'||mode==='duel1v1'&&data.edition==null?'classic':data.edition??'mobile';
 if(edition!=='classic'&&edition!=='mobile')fail('未知的武将版本。');
 const ruleset=data.ruleset??(mode==='team3v3'&&edition==='mobile'?'all':'standard');
 if(!validRuleset(ruleset,edition))fail('未知的武将包。');
 const draftMode=data.draftMode??'random';
 if(draftMode!=='free'&&draftMode!=='random')fail('未知的选将方式。');
 const agentVision=data.agentVision??'seat';if(agentVision!=='seat'&&agentVision!=='omniscient')fail('未知的模型视角。');
 return {code,size,mode,edition,...(mode==='team3v3'&&data.dualCommand===true?{dualCommand:true}:{}),...(mode==='identity'?{identityDeck:'military' as const}:{}),ruleset:mode==='duel1v1'?'standard':draftMode==='free'&&!isCompetitive(mode)&&ruleset!=='all'?'expansion':ruleset,draftMode:mode==='kingdoms'||isCompetitive(mode)?'random':draftMode,agentVision:mode==='kingdoms'?'seat':agentVision,host:uid,members:{[uid]:name},seats:Array.from({length:size},blank),phase:"lobby",game:null,paused:null,blocked:null,lease:null,retry:null,watch:now,notice:""};
}
function controlledSeat(r:Room,uid:string,id?:string){
 const mine=r.seats.map((s,i)=>s.owner===uid&&s.kind==='human'?i:-1).filter(i=>i>=0);
 if(r.dualCommand&&r.game){
   const game=r.game;
   const acting=mine.find(i=>{const d=getDecision(game,i);return d?.seat===i&&(!id||id===d.id)});
   if(acting!==undefined)return acting;
   return mine.find(i=>i===1||i===4)??-1;
 }
 return mine[0]??-1;
}
export function project(r:Room,uid:string,as:unknown,now=Date.now()) {
 const mode=roomMode(r);
 const pureAI=pure(r);
 const owned=controlledSeat(r,uid);
 const allowPov=pureAI&&mode!=='kingdoms';
 const spectatorView=allowPov&&typeof as==="number"&&Number.isInteger(as)&&as>=0&&as<r.size?as:null;
 const seeAll=allowPov&&as==="all"; const pov=owned>=0?owned:spectatorView;
 const d=r.game?getDecision(r.game,pov):null;
 const rawDecision=r.game?.competition?.pending[pov??-1]??r.game?.decision;
 // Private looks may include faces outside every player's hand, even in the all-hands spectator view.
 const brushLook=rawDecision?.options.some(o=>o.next.some(t=>t.k==='mobileBrushResolve'));
 const privateDeck=!!r.game&&(!!currentStargaze(r.game)||!!rawDecision?.privateToActor||brushLook||['七星','大雾','狂风','攻心','化身','新生','审时','魄袭','鸿举','征荣'].includes(rawDecision?.skillContext?.skill??''));
 const visibleDecision=d&&r.game&&d.seat===owned?humanDecision(r.game,d):
   d&&(seeAll||d.seat===pov)&&!privateDeck&&!d.options.some(o=>o.targetSeat!==undefined)?d:null;
 const privateResponse=rawDecision?.privateResponse??rawDecision?.options.some(option=>option.next.some(
   step=>step.k==='payResponse'&&(step.req?.name==='无懈可击'||step.req?.name==='桃')
 ));
 const hiddenResponse=!!(d&&(privateResponse||mode==='kingdoms'&&rawDecision?.privateToActor)&&!seeAll&&d.seat!==pov);
 const pendingSeat=d&&!hiddenResponse?d.seat:null;
 // During a private response, polling permission must not identify which seat holds a playable card.
 const schedulerSeat=r.game?.decision?.seat??d?.seat;
 const modelPending=!!(d&&schedulerSeat!==undefined&&r.phase==='playing'&&!r.paused&&(
   hiddenResponse?r.seats.some(s=>s.kind==='model'||s.trustee):r.seats[schedulerSeat]?.kind==='model'||r.seats[schedulerSeat]?.trustee
 ));
 const deathWatch=r.dualCommand?undefined:deathWatchView(r,uid);
 const game=r.game?view(r.game,pov,seeAll):null;
 const watching=deathWatch?.outgoing;
 const team=owned>=0&&r.game?.players[owned].alive&&(mode==='team2v2'||mode==='team3v3')?r.game.players[owned].role:undefined;
 if(game&&r.game&&watching?.status==='approved'){
   // Share only the current printed hand. The observer keeps their own POV for roles,
   // unrevealed generals, private prompts, piles and hidden response windows.
   const target=watching.target, {cards,players}=r.game;
   game.players[target].hand=players[target].hand.map(id=>({...cards[id]}));
 }
 return {code:r.code,edition:r.edition??'classic',matchNumber:r.matchNumber??1,size:r.size,mode,roleCounts:mode==='kingdoms'||isCompetitive(mode)?undefined:roleCounts(r.size),draftMode:r.draftMode??'random',agentVision:r.agentVision??'seat',ruleset:r.ruleset??'standard',host:r.host===uid,me:r.members[uid]??"",phase:r.phase,pureAI,paused:r.paused,notice:r.notice,blockedSeat:r.blocked,
   ...(r.platformMatchId&&owned>=0?{platformMatchId:r.platformMatchId}:{}),
   ...(r.phase==='ended'&&r.ruleJournal&&r.seats.some(s=>s.owner===uid)?{hasRuleJournal:true}:{}),
   ...(r.dualCommand?{dualCommand:true,controlledSeat:owned}:{}),chat:publicChatMessages(r.chat??[]),chatMembers:chatMembers(r),...chatStatuses(r),emotes:publicEmotes(r,now),
   ...(team?{teamChat:r.teamChat?.[team]??[]}:{}),...(r.seasonPool?{seasonPool:r.seasonPool}:{}),
   decisionDeadline:r.paused||hiddenResponse?null:(rawDecision?.seat===owned?r.draftDeadline:undefined)??r.timer?.expires??null,serverNow:now,
   seats:r.seats.map((s,index)=>({index,kind:s.kind,name:s.name,ownerName:r.members[s.owner]??"",mine:s.owner===uid,provider:s.ai?.provider,model:s.ai?.model,effort:s.ai?(s.ai.effort??defaultEffort(s.ai.provider)):undefined,limit:s.ai?.limit,
     ...(s.kind==='model'&&s.ai?.provider===inverseProvider?{modelRun:inverseModelRun}:{}),
     ...(s.trustee?{trustee:true}:{}),
     ...(s.ai?{keepForRematch:s.ai.keepForRematch===true,needsKey:r.phase==='lobby'&&s.ai.provider!==inverseProvider&&!s.ai.cipher}:{}),
     ...(s.ai?.provider==='custom'&&s.owner===uid?{endpoint:s.ai.endpoint}:{}),
     ...(s.ai?.provider==='localrl'&&s.owner===uid?{endpoint:s.ai.endpoint}:{}),
     ...(s.ai&&(r.phase!=='playing'||(s.owner===uid&&s.ai.provider!==inverseProvider)||seeAll||spectatorView===index)?{calls:s.ai.calls}:{})})),
   ...(deathWatch?{deathWatch}:{}),game,pendingSeat,modelPending,decision:visibleDecision};
}
export function modelScope(r:Room,i:number){return seatKeyScope(r.code,i,r.seats[i].owner);}
// 狂才: conserve the same deadline through card → target → cancel, across
// reconnects and model leases. Response prompts get their own five seconds.
function kuangcaiWindow(g:NonNullable<Room['game']>) {
 const used=g.turn.eastKuangcai, d=g.decision
 if(!d||d.seat!==g.active||g.phase!=='出牌阶段'||!Number.isInteger(used)||used<0)return
 const response=d.timedResponse||d.privateResponse
 return {key:g.turns+'/'+g.active+'/'+(response?'r'+d.id:used),ms:1000*(response?5:Math.max(1,5-used))}
}
export function syncTimer(r:Room,now:number){
 const d=r.game?.decision;
 const parallel=Object.keys(r.game?.competition?.pending??{}).length>0;
 if(!parallel||r.phase!=='playing'||r.paused)delete r.draftDeadline;
 else r.draftDeadline??=now+(r.game?.mode==='team2v2'?30000:45000);
 if(r.phase!=='playing'||r.paused||!d){
   const changed=!!r.timer;r.timer=null;return changed;
 }
 const window=kuangcaiWindow(r.game!)
 if(r.timer?.id===d.id&&r.timer.skillWindow===window?.key)return false;
 if(window){
   const keep=r.timer?.skillWindow===window.key?r.timer.expires:undefined
   const lease=r.lease?.decision===d.id?r.lease.deadline:undefined
   r.timer={id:d.id,expires:Math.min(keep??now+window.ms,lease??Infinity),skillWindow:window.key}
   return true
 }
 const ai=r.seats[d.seat].ai;
 const deadline=r.lease?.decision===d.id?r.lease.deadline:undefined;
 const freePick=r.game?.draftMode==='free'&&r.game.phase==='选将'&&d.options[0]?.id.startsWith('hero:');
 r.timer={id:d.id,expires:deadline??(!ai?r.draftDeadline:undefined)??now+(ai?modelWaitMs(ai.effort,ai.provider):freePick?120000:r.game?.mode==='team2v2'&&r.game.phase==='选将'?30000:45000)};
 return true;
}
export function endIfWon(r:Room){
 expireDeathWatches(r);
 if(r.game?.winner){
   delete r.inverseState;delete r.autoTurn;
   invalidateChat(r,'牌局已结束。');r.phase="ended";r.paused=null;r.blocked=null;r.lease=null;r.retry=null;
   for(const seat of r.seats)if(seat.ai&&!seat.ai.keepForRematch)seat.ai.cipher="";
 }
}
export function defaultOption(d:NonNullable<ReturnType<typeof getDecision>>){
 for(const id of ['pass','end','done','confirm','cancel']){
   if(d.options.some(o=>o.id===id))return id;
 }
 return (d.options.find(o=>/^(?:放弃|跳过|不发动|结束出牌|取消|不使用|不打出|不响应)/.test(o.label))??d.options[0]).id;
}
export function resetLease(r:Room){r.lease=null;r.retry=null;}
export function advance(r:Room,seat:number,id:string,choice:string,actor:Actor='human'){
 if(!r.game)fail("牌局尚未开始。");
 const decision=getDecision(r.game,seat);
 if(!decision||decision.seat!==seat||decision.id!==id||!decision.options.some(o=>o.id===choice))fail("选择已过期，请刷新牌桌。",409);
 r.game=ruleTransition(r,{op:'act',seat,id,choice},actor)!;if(!r.lease||r.lease.decision===id)resetLease(r);endIfWon(r);ambientAfterDeal(r);
}
export function advanceBatch(r:Room,seat:number,id:string,ids:unknown,actor:Actor='human'):boolean{
 const game=r.game&&ruleTransition(r,{op:'batch',seat,id,cards:ids},actor);
 if(!game)return false;
 r.game=game;resetLease(r);endIfWon(r);ambientAfterDeal(r);return true;
}
export async function change(r:Room,uid:string,b:Data,master:string,now:number){
 const op=b.op;
 if(op==="join"){
   if(r.phase==="closed")fail("房间已关闭。",410);
   if(!r.members[uid]&&Object.keys(r.members).length>=100)fail("观战席已满。");
   r.members[uid]=str(b.name,24)||r.members[uid]||"访客";return;
 }
 if(!r.members[uid])fail("请先输入昵称加入房间。",403);
 if(r.phase==="closed")fail("房间已关闭。",410);
 const host=r.host===uid;
 if(op==='preselect'){
   const game=r.game,seat=controlledSeat(r,uid),hero=str(b.hero,40);
   const c=game?.competition,d=c?.pending[seat];
   if(r.phase!=='playing'||game?.mode!=='team2v2'||!d||d.id!==b.decisionId||!c.picks[seat].includes(hero))fail('选将已结束或无权预选。',409);
   ruleTransition(r,{op:'intent',seat,id:d.id,hero},'human');return;
 }
 if(op==='requestWatch'||op==='answerWatch'||op==='leaveWatch'){
   if(r.dualCommand)fail('双人统率使用队伍视角。');
   return changeDeathWatch(r,uid,b);
 }
 if(op==='rematch'){
   if(!host)fail('仅房主可以再开一局。',403);
   const match=r.matchNumber??1, requested=b.matchNumber??1;
   if(match>1&&requested===match-1)return;
   if(requested!==match)fail('牌局已更新，请刷新牌桌。',409);
   if(r.phase!=='ended'||!r.game?.winner)fail('请在牌局结算后再开一局。',409);
   r.mode=roomMode(r);
   if(r.mode==='identity')r.identityDeck='military';
   r.matchNumber=match+1;
   r.decisionBase=r.game.counter;
   r.historyBase=(r.historyBase??0)+(r.game.memory?.archived??0);
   delete r.inverseState;delete r.autoTurn;delete r.draftDeadline;delete r.ruleJournal;r.phase='lobby';r.game=null;r.paused=null;r.blocked=null;r.timer=null;
   r.notice='';r.watch=now;resetLease(r);
   delete r.lobbyHistory;delete r.emoteFeed;delete r.deathWatch;delete r.chat;delete r.teamChat;delete r.chatReceipts;
   delete r.chatJobs;delete r.chatCursor;delete r.nextChatAt;delete r.chatAmbient;
   return;
 }
 if(op==='fillModels'){
   const source=integer(b.index,0,r.size-1,'无效座位。');
   await fillModelSeats(r,uid,source,master);return;
 }
 if(op==="chat"){sendChat(r,uid,b.text,b.clientId,now);return;}
 if(op==='teamChat'){sendTeamChat(r,uid,b.text,b.clientId,now);return;}
 if(op==="close"){
   if(!host)fail("仅房主可关闭房间。",403);
   for(const s of r.seats)if(s.ai)s.ai.cipher="";
   delete r.inverseState;delete r.autoTurn;
   invalidateChat(r,'房间已关闭。');r.phase="closed";r.game=null;r.lease=null;return;
 }
 if(op==="leave"){
   if(r.phase==="lobby"){
     for(let i=0;i<r.size;i++)if(r.seats[i].owner===uid){invalidateChat(r,'提供者已离席。',i);r.seats[i]=blank();}
     delete r.members[uid];if(r.chatReceipts)delete r.chatReceipts[uid];
     if(host){r.host=Object.keys(r.members)[0]??"";if(!r.host)r.phase="closed";}
   }
   return;
 }
 if(op==="seat"||op==="revoke"){
   const i=integer(b.index,0,r.size-1,"无效座位。"), seat=r.seats[i];
   if(op==="revoke"){
     if(seat.ai?.provider===inverseProvider&&r.phase!=='lobby')fail('墨阵 V16 仅能在准备阶段离座。',409);
     if(seat.owner!==uid||!seat.ai)fail("只能撤销自己提供的模型。",403);
     invalidateChat(r,'模型凭据已撤销。',i);
     if(r.phase==="lobby")r.seats[i]=blank();
     else{
       seat.ai.cipher="";delete seat.ai.keepForRematch;
       if(r.phase==="playing"){r.paused="模型凭据已撤销，等待提供者重新连接。";r.blocked=i;resetLease(r);}
     }
     return;
   }
   const replace=r.phase==="playing"&&r.paused&&r.blocked===i&&seat.owner===uid&&seat.kind==="model"&&b.kind==="model";
   if(r.phase!=="lobby"&&!replace)fail("开局后已锁定座位。",409);
   if(seat.kind!=="empty"&&seat.owner!==uid)fail("此座位属于另一名玩家。",403);
   if(r.dualCommand){
     const team=i<3?[0,1,2]:[3,4,5];
     if(b.kind==='empty'&&seat.owner===uid){for(const slot of team)r.seats[slot]=blank();return;}
     if(b.kind!=='human')fail('双人统率由两名真人分别控制三席。');
     if(team.some(slot=>r.seats[slot].kind!=='empty'&&r.seats[slot].owner!==uid)||r.seats.some((s,slot)=>s.owner===uid&&!team.includes(slot)))fail('只能执掌一支完整队伍。',409);
     for(const slot of team){const title=slot===1||slot===4?'主帅':'前锋'+(slot===0||slot===3?'甲':'乙');r.seats[slot]={kind:'human',owner:uid,name:r.members[uid]+'·'+title};}
     return;
   }
   if(b.kind==="empty"){invalidateChat(r,"模型已离席。",i);r.seats[i]=blank();return;}
   if(b.kind==="human"){
      if(r.seats.some((s,idx)=>idx!==i&&s.owner===uid&&s.kind==="human"))fail("每人可亲自坐一个座位。",409);
      invalidateChat(r,"模型席位已更换。",i);r.seats[i]={kind:"human",owner:uid,name:r.members[uid]};return;
   }
   if(b.kind!=="model")fail("请选择座位类型。");
   const provider=b.provider===undefined&&seat.kind==='empty'?inverseProvider:str(b.provider);const preset=Object.hasOwn(presets,provider)?presets[provider]:null;
   if(provider===inverseProvider){
     if(!supportsInverse(r))fail('该牌桌的模式或人数不支持墨阵 V16。');
     if(r.phase!=='lobby'||seat.kind!=='empty')fail('请在准备阶段选择一个空席。',409);
     invalidateChat(r,'模型席位已更换。',i);
     r.seats[i]={kind:'model',owner:uid,name:'墨阵 AI '+(i+1),
       ai:{provider,model:inverseModel,endpoint:'',cipher:'',calls:0,limit:10000,keepForRematch:true}};
     return;
   }
   if(!preset&&provider!=="custom"&&provider!=="localrl")fail("请选择模型平台。");
   const base=provider==="localrl"?(str(b.endpoint,512)||DEFAULT_LOCAL_RL_URL):(preset?.url??str(b.endpoint,512));
   const endpoint=provider==="localrl"?localEndpointURL(base):endpointURL(base);
   const model=str(b.model,150)||(provider==="localrl"?"ink-rl-v2":preset?.model||"");
   const effort=b.effort??defaultEffort(provider);
   if(!isEffort(effort))fail('无效的思考强度。');
   if((provider==='openai'||provider==='gemini'||provider==='custom')&&!knownEfforts(provider,model).includes(effort))fail('当前模型不支持所选思考强度。');
   const key=provider==="localrl"?"local-rl":(typeof b.key==="string"?b.key.trim():"");
   if(!model||!key||key.length>4096)fail("请填写模型名称和有效的 API Key。");
   const calls=seat.ai?.calls??0;
   const limit=integer(b.limit??(provider==="localrl"?2000:160),1,10000,"调用上限须为 1 至 10000 的整数。");
   if(limit<=calls)fail("调用上限须高于已使用次数。");
   const cipher=await seal(master,seatKeyScope(r.code,i,uid),key);
   const keepRematch=provider==="localrl"?b.keepForRematch!==false:b.keepForRematch===true;
   invalidateChat(r,"模型席位已重新配置。",i);r.seats[i]={kind:"model",owner:uid,name:replace?seat.name:str(b.name,24)||(provider==="localrl"?`墨阵AI-${i+1}`:model.slice(0,24)),ai:{provider,endpoint,model,effort,cipher,calls,limit,...(keepRematch?{keepForRematch:true}:{})}};
   if(replace){r.paused=null;r.blocked=null;r.watch=now;resetLease(r);}
   return;
 }
 if(op==="start"){
   if(!host)fail("仅房主可开局。",403);
   if((b.matchNumber??1)!==(r.matchNumber??1))fail('牌局已更新，请刷新牌桌。',409);
   if(r.phase!=="lobby"||r.seats.some(s=>s.kind==="empty"))fail("请先坐满所选人数。",409);
   const blocked=r.seats.findIndex(s=>s.ai&&s.ai.provider!==inverseProvider&&(!s.ai.cipher||s.ai.calls>=s.ai.limit));
   if(blocked>=0)fail((blocked+1)+'号模型席需要提供者补充凭据或提高调用上限。',409);
   delete r.inverseState;delete r.autoTurn;
   for(const seat of r.seats)if(seat.ai?.provider===inverseProvider)seat.ai.calls=0;
   r.game=ruleTransition(r,{op:'start',edition:r.edition,names:r.seats.map(s=>s.name),ruleset:r.ruleset??'standard',draft:r.draftMode??'random',mode:roomMode(r),counter:r.decisionBase??0,pool:r.seasonPool},'automatic')!;if(r.lobbyHistory&&r.game.memory){
     r.game.memory.archived=r.lobbyHistory.archived;
     r.game.memory.rows.unshift(...r.lobbyHistory.rows);delete r.lobbyHistory;
   }
   if(pure(r)&&r.seats.some(s=>s.ai?.provider!==inverseProvider))r.chatAmbient='armed';
   r.replayFromStart=true;r.phase="playing";r.watch=now;return;
 }
 if(op==="resume"){
   if(r.phase!=="playing")fail("当前没有进行中的对局。");
   if(r.blocked!==null){
      const s=r.seats[r.blocked];if(s.owner!==uid)fail("请模型提供者恢复自己的席位。",403);
      if(!s.ai?.cipher||s.ai.calls>=s.ai.limit)fail("请先为该座位重新配置凭据或提高上限。");
   }
   r.paused=null;r.blocked=null;r.watch=now;return;
 }
 if(op==="act"){
   if(!r.game||r.phase!=="playing"||r.paused)fail("牌局尚未开始或已暂停。",409);
   const i=controlledSeat(r,uid,str(b.decisionId,100));
   if(i<0)fail("观战席无法为玩家出牌。",403);
   if(r.seats[i].trustee)fail("此席位正在托管，可先收回控制权。",409);
   if(r.platformMatchId)r.seats[i].missedDecisions=0;
   if(b.optionId==='cards-batch'){
     let ids:unknown=b.cardIds;
     if(typeof ids==='string'){try{ids=JSON.parse(ids)}catch{fail('选牌格式无效。')}}
     if(!advanceBatch(r,i,str(b.decisionId,100),ids))fail('选牌已过期或不符合本次牌数、牌区及花色要求。',409);
     return;
   }
   if(b.optionId==='stargaze-layout'){
     let layout:unknown;
     try{layout=JSON.parse(str(b.layout,500));}catch{fail('观星排列格式无效。');}
     if(!ruleTransition(r,{op:'layout',seat:i,id:str(b.decisionId,100),layout},'human'))fail('观星选择已失效或牌序无效。',409);
     resetLease(r);endIfWon(r);return;
   }
   advance(r,i,str(b.decisionId,100),str(b.optionId,300));return;
 }
 fail("未知的牌桌操作。",400);
}
