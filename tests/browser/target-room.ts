// Drives the real rules and visibility code with a repeatable deal for the browser regression.
import { createInterface } from 'node:readline';
import { mountainPrepare } from '../../game/expansions/mountain';
import { mountGodPrepare } from '../../game/expansions/mountain-gods';
import { heroes as heroCatalog } from '../../game/catalog';
import { give, pick, play, run, table } from '../../game/card-test-support';
import { log } from '../../game/shared';
import { change, makeRoom, project, syncTimer } from '../../server/room';

const code = 'TARGET';
function deal(
  size: number,
  scenario: 'slash' | 'group' | 'multiple' | 'redirect' | 'stargaze' | 'rende' | 'shadowArmy' | 'mountSoul' | 'awakenedDengAi' |
    'rescue' | 'response' | 'choice' | 'crowdedZones' | 'revealJudge' | 'revealHarvest' |
    'batchDiscard'|'batchBalance'|'batchRaid'|'batchStars'|'batchIce'|'chainToggle'|'chainFire'|'chainThunder'|'chainTable'|
    'chainRecastOnly'|'chainPangTong'|
    'soulDodgeSingle'|'soulDodgeDouble'|'soulDodgeBlocked'|'skillMarks'|'inkExchange'|'inkOranges'|
    'awakenedSima'|'avatarOffer'|'stealOffer'|'dockSingle'|'dockTable'|'dockCrowded'|'dockEmpty'|'dockResponse',
) {
  const room = makeRoom(code, 'seat0', { size, name: '青山' }, Date.now());
  const chain = scenario.startsWith('chain');
  const dock = scenario.startsWith('dock');
  const game = table(size, dock ? 'military8' : chain ? 'identity' : 'standard');
  if (chain) room.mode = 'identity';
  const heroes = [
    '张飞',
    '马超',
    '黄盖',
    '甘宁',
    '吕蒙',
    '周瑜',
    '孙权',
    '许褚',
  ];
  if (dock) {
    room.mode = 'military8'
    game.ruleset = room.ruleset = 'all'
    heroes.splice(0, heroes.length, '界徐盛', '马谡', '神关羽', '神诸葛亮', '神刘备', '神吕布', '张绣', '神甘宁')
    const names = ['江上客','松风','南渡','青崖','淮水','玄衣','浮梁','听潮']
    game.players.forEach((player, i) => {
      const meta = heroCatalog.find(h => h.name === heroes[i])!
      Object.assign(player, {name:names[i], faction:meta.faction === '神' ? '群' : meta.faction,
        hp:meta.hp, maxHp:meta.hp, gender:meta.gender})
    })
    game.active = scenario === 'dockSingle' ? 0 : 1
    game.round = 2
    if (scenario !== 'dockEmpty') {
      give(game,0,'藤甲','equip')
      give(game,0,'的卢','equip')
      game.players[0].flags.chained = true
      game.players[5].flags.chained = true
      if (scenario === 'dockResponse') {
        for (const name of ['闪','无懈可击','杀']) give(game,0,name)
      } else give(game,0,'雷杀')
    }
    if (scenario === 'dockTable' || scenario === 'dockCrowded') {
      for (const name of ['闪','桃','铁索连环','火杀','酒']) give(game,0,name)
      for (let i = 1; i < size; i++) game.players[i].hand.push(...game.pile.splice(-3))
      give(game,3,'八卦阵','equip')
      if (scenario === 'dockCrowded') game.players[0].hand.push(...game.pile.splice(-18))
    }
  }
  if (scenario === 'awakenedDengAi') { game.ruleset=room.ruleset='expansion';heroes[0]='邓艾' }
  if (scenario === 'awakenedSima' || scenario === 'avatarOffer' || scenario === 'stealOffer') {
    game.ruleset = room.ruleset = 'all'
    heroes[0] = scenario === 'awakenedSima' ? '神司马懿' : scenario === 'avatarOffer' ? '左慈' : '神张辽'
    if (scenario === 'stealOffer') heroes[1] = '孙权'
  }
  if (scenario === 'inkExchange' || scenario === 'inkOranges') {
    game.ruleset = room.ruleset = 'all';
    heroes[0] = scenario === 'inkExchange' ? '吴国太' : '陆绩';
  }
  if (scenario === 'skillMarks') {
    game.ruleset = room.ruleset = 'expansion';
    heroes[0] = '张绣';
    heroes[1] = '神诸葛亮';
    game.players[1].flags.stars = [game.pile.pop()!];
    game.players[1].flags.fogFrom = [1];
    game.turn.xiongluanTo = 1;
  }
  if (scenario === 'redirect') heroes[1] = '大乔';
  if (scenario === 'chainPangTong') {
    game.ruleset = room.ruleset = 'all';
    heroes[0] = '庞统';
  }
  if (scenario === 'revealJudge') heroes[0] = '司马懿';
  if (scenario==='batchBalance') heroes[0]='孙权';
  if (scenario==='batchRaid'||scenario==='batchStars'){
    game.ruleset=room.ruleset='expansion';
    heroes[0]=scenario==='batchRaid'?'神甘宁':'神诸葛亮';
  }
  if (scenario === 'stargaze') heroes[0] = '诸葛亮';
  if (scenario === 'rende') heroes[0] = '刘备';
  if (scenario.startsWith('soulDodge')) {
    game.ruleset=room.ruleset='all';heroes[0]='神赵云';heroes[1]='张飞';
    game.players[0].hp=game.players[0].maxHp=2;
    if(scenario==='soulDodgeBlocked'){heroes[1]='黄忠';game.players[1].hp=2;}
    game.active=1;
  }
  if (scenario === 'shadowArmy' || scenario === 'mountSoul') {
    game.ruleset = room.ruleset = 'expansion';
    heroes[0] = scenario==='shadowArmy'?'王平':'神赵云';
    if(scenario==='mountSoul')game.players[0].hp=game.players[0].maxHp=2;
  }
  game.players.forEach((player, i) => {
    player.hero = heroes[i];
    room.members['seat' + i] = player.name;
    room.seats[i] = { owner: 'seat' + i, kind: 'human', name: player.name };
  });
  room.members.viewer = '观众';
  if (scenario === 'awakenedSima') {
    game.players[0].flags.endurance = 4
    mountGodPrepare(game,0)
  }
  if (scenario === 'avatarOffer') game.players[0].flags.avatars = ['司马懿','孙坚']
  if(dock) {
    if(scenario==='dockTable')play(game,give(game,1,'无中生有'),1)
  } else if(scenario==='inkExchange') {
    give(game,1,'八卦阵','equip');give(game,3,'诸葛连弩','equip')
  } else if(scenario==='inkOranges'){
    game.players[0].flags.oranges=2
  } else if(scenario.startsWith('soulDodge')) {
    give(game,0,'杀','hand','梅花');give(game,0,'桃','hand','红桃');
    if(scenario!=='soulDodgeSingle')give(game,0,'过河拆桥','hand','梅花');
    give(game,1,'杀','hand','黑桃');give(game,1,'桃');
  } else if (scenario==='awakenedDengAi') {
    game.players[0].flags.fields=[game.pile.pop()!,game.pile.pop()!,game.pile.pop()!];mountainPrepare(game,0);give(game,1,'桃');
  } else if (scenario==='shadowArmy') {
    give(game,0,'闪');give(game,1,'桃');give(game,1,'杀');
  } else if (scenario==='mountSoul') {
    give(game,0,'闪','hand','方块');give(game,0,'闪','hand','方块');
  } else if (chain) {
    game.log.length = 0;
    if (scenario === 'chainTable') {
      game.players[4].flags.chained = true;
      log(game, heroes[4] + ' 已横置。');
      give(game,0,'铁索连环');give(game,0,'火杀');
    } else if (scenario === 'chainRecastOnly') {
      game.turn.wanglieStop = true;
      give(game, 0, '铁索连环');
    } else if (scenario === 'chainPangTong') {
      give(game, 0, '杀', 'hand', '梅花');
    } else if(scenario==='chainToggle'){
      game.players[1].flags.flipped=true;
      for(let count=0;count<4;count++)give(game,0,'铁索连环');
    }else{
      for(const i of [1,2,4])game.players[i].flags.chained=true;
      give(game,0,scenario==='chainFire'?'火杀':'雷杀');
    }
  } else if (scenario === 'group') {
    give(game, 0, '南蛮入侵');
    give(game, size - 1, '无懈可击');
    give(game, 2, '杀');
    give(game, 4, '杀');
  } else if (scenario === 'rende') {
    give(game, 0, '闪');
    give(game, 0, '桃');
  } else if (scenario === 'response') {
    give(game, 0, '闪');
  } else if (scenario === 'rescue') {
    give(game, 0, '桃');
    game.players[1].hp = 1;
  } else if (scenario === 'revealJudge') {
    give(game,0,'桃','hand','红桃');give(game,0,'杀');
  } else if (scenario === 'revealHarvest') {
    give(game,0,'五谷丰登');give(game,0,'闪');
  } else if(scenario==='batchDiscard'){
    game.players[0].hp=1;
    for(const name of ['杀','桃','闪','决斗'])give(game,0,name);
    give(game,1,'闪');
  } else if(scenario==='batchBalance'){
    give(game,0,'桃');give(game,0,'闪');give(game,0,'八卦阵','equip');
  } else if(scenario==='batchRaid'){
    give(game,0,'杀','hand','黑桃');give(game,0,'杀','hand','梅花');
    give(game,1,'桃','hand','红桃');give(game,1,'闪','hand','方块');give(game,1,'桃','hand','红桃');
  } else if(scenario==='batchStars'){
    give(game,0,'杀');give(game,0,'闪');
    game.players[0].flags.stars=[game.pile.pop()!,game.pile.pop()!]
  } else if(scenario==='batchIce'){
    give(game,0,'寒冰剑','equip');give(game,1,'闪');give(game,1,'杀');give(game,1,'八卦阵','equip');
  } else if (scenario === 'choice') {
    give(game, 0, '杀');
    give(game, 0, '无中生有');
  } else if (scenario === 'crowdedZones') {
    give(game, 5, '八卦阵', 'equip');give(game, 5, '乐不思蜀', 'judge');
    give(game, 6, '麒麟弓', 'equip');give(game, 6, '乐不思蜀', 'judge');
  } else if (scenario !== 'stargaze') {
    give(game, 0, '杀');
    if (scenario === 'multiple') give(game, 0, '方天画戟', 'equip');
    give(game, 1, scenario === 'redirect' ? '桃' : '闪');
    give(game, 2, '闪');
  }
  if (scenario === 'dockResponse') {
    give(game,1,'赤兔','equip')
    play(game,give(game,1,'火杀'),1)
    pick(game,'seat:0')
  } else if (scenario === 'stargaze') run(game, { k: 'stargazeOffer', seat: 0 }, { k: 'draw', seat: 0, n: 2 }, { k: 'play', seat: 0 });
  else if (scenario === 'avatarOffer') run(game,{k:'mountAvatar',seat:0},{k:'play',seat:0})
  else if (scenario === 'stealOffer') run(game,{k:'tgOffer',seat:0,to:1,names:['制衡']},{k:'play',seat:0})
  else if(scenario==='inkOranges')run(game,{k:'shadowGiftOrange',seat:0},{k:'play',seat:0})
  else if(scenario==='revealJudge') run(game,{k:'judge',seat:1,then:{k:'windLightningResult',seat:2,to:1}},{k:'play',seat:0});
  else if(scenario==='batchDiscard')run(game,{k:'discardPhase',seat:0},{k:'response',seat:1,name:'闪',success:[],failure:[]});
  else if(scenario==='batchBalance')run(game,{k:'genBuild',seat:0,s:'制衡',ids:[],chosen:[]},{k:'play',seat:0});
  else if(scenario==='batchRaid')run(game,{k:'tgPoxiSee',seat:0,to:1},{k:'play',seat:0});
  else if(scenario==='batchStars')run(game,{k:'godsStarSwap',seat:0,give:[],take:[]},{k:'play',seat:0});
  else if(scenario==='batchIce')run(game,{k:'cardChooseFrom',name:'寒冰剑',from:0,to:1,more:2},{k:'play',seat:0});
  else if (scenario === 'response') run(game,{k:'slash',from:2,to:0,name:'杀'},{k:'play',seat:0});
  else if (scenario === 'rescue') run(game,{k:'damage',from:2,to:1,n:1,name:'杀'},{k:'play',seat:0});
  else run(game, { k: 'play', seat: game.active });
  room.game = game;
  room.phase = 'playing';
  syncTimer(room, Date.now());
  return room;
}
let room = deal(8, 'slash');
for await (const line of createInterface({ input: process.stdin })) {
  try {
    const { seat = 0, op, size, scenario, modelTableView, viewAs, ...args } = JSON.parse(line);
    const uid = seat < 0 ? 'viewer' : 'seat' + seat;
    if (op === 'reset') room = deal(size, scenario);
    if (op === 'shorten' && room.timer) room.timer.expires = Date.now()+2000;
    if (op === 'act') await change(room, uid, { op, ...args }, '', Date.now());
    syncTimer(room, Date.now());
    // A spectator can exercise real pure-model projections and change POV while the
    // test harness drives the same authoritative game through its deterministic actors.
    const projection = modelTableView && seat < 0
      ? {...room, seats:room.seats.map(s=>({...s, kind:'model' as const}))} : room;
    console.log(JSON.stringify({ room: project(projection, uid, viewAs) }));
  } catch (error) {
    console.log(JSON.stringify({ error: String(error) }));
  }
}
