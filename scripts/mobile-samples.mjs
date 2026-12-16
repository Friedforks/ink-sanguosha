// Opt-in. Only hand-written, anonymous quiz data crosses the local CLI boundary.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync,existsSync,renameSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {buildClaudeArgs,buildClaudeEnvironment,parseClaudeStream,resolveClaudeExecutable,resolveGatewayConfig} from './agent-workflow/provider.mjs'

const model='deepseek-flash'
const file=new URL('../docs/expansions/mobile-samples.json',import.meta.url)
// Each batch owns fixed questions. A CLI argument cannot mint a fresh allowance.
const batches=new Map([
['support-5',[
  [65,'identity','良助','有人在其出牌阶段回血，可让他摸二或自己摸一。','甲在乙的出牌阶段回血，甲并非乙，能否发动？',['能','不能'],1],
  [80,'identity','黩武','攻击范围内目标有几点体力便弃几张，最少一张，若其濒死你失去一点体力。','目标体力一，受到这一点伤害后进入濒死又被救回，你失去几点体力？',['一','零'],0],
  [81,'identity','影兵','带咒者使用同花色牌时摸一，以此摸第二次后移去咒。','咒为梅花，先后使用梅花、黑桃、梅花，摸几张？',['一','二'],1],
  [91,'identity','设伏','只在自己回合外才能取消他人使用的已记录牌。','自己回合内对手使用记录的牌，能否取消？',['不能','能'],0],
  [133,'identity','焚城','若上一位弃牌，至少比他多弃一，否则从一张起。拒绝弃牌者受两点火伤。','前一人弃三张，后一人仅有三张可弃，且无防护。后一人受几点伤害？',['零','二'],1],
  [215,'identity','先辅','绑定角色受伤后存活，你也受同等伤害。','绑定角色受到两点伤害后死亡，你因此受到几点伤害？',['零','二'],0],
  [230,'identity','天辩','拼点时可以用牌堆顶牌，红桃按十三算。','用顶牌红桃二，对手黑桃十二，谁胜？',['对手','自己'],1],
  [258,'identity','精械','濒死可重铸防具，回复至体力一。','原体力负一，成功使用后回复几点体力？',['二','一'],0],
  [288,'identity','凌人','三种类型有无各猜一次，至少一对加伤，至少二对摸二，全对额外获得技能。','猜三类都有，实际仅基本和装备。摸几张？',['零','二'],1],
  [336,'identity','天翊','准备阶段，所有存活角色都曾受伤方可觉醒。','存活角色均受过伤，另有已死亡角色从未受伤，条件满足吗？',['满足','不满足'],0],
  [91,'identity','贲育','要反击须弃比伤害来源当前手牌数更多的牌。','来源手牌三张，你只有三张可弃，能否反击？',['能','不能'],1],
  [215,'identity','筹策','红色判定使选定角色摸一，若选先辅角色则改为二。','红桃判定，选先辅角色，摸几张？',['二','一'],0],
  [230,'identity','谏征','发动后取消原目标，仅当杀并非黑色时自己成为目标。','黑桃杀被这样干预，技能处理后还有几个目标？',['零','一'],0],
  [288,'identity','伏间','全员均有手牌时查看随机对手若干手牌，数量为全场最小手牌数。','自己一张，其他各三张，查看几张？',['三','一'],1],
  [336,'identity','辉逝','仅当自身上限不低于存活人数且目标有未觉醒技能时可令该技能达标，否则目标摸四。','上限四，存活五人，目标有未觉醒技。目标摸几张？',['四','零'],0],
]],
['support-4',[
  [90,'identity','举义','准备阶段，已受伤且体力上限大于场上角色数时觉醒。','五人均存活，你上限五、体力三，能否觉醒？',['能','不能'],1],
  [92,'identity','戚乱','回合结束时，本回合你每击杀一名其他人，摸三张。','他人回合中你击杀了两名角色，回合结束时因此摸几张？',['六','三','零'],0],
  [129,'identity','暗箭','使用杀对目标造成伤害时，若你不在目标的攻击范围内，伤害加一。','目标到你距离二，目标攻击范围一，你的杀原伤害一。最终伤害几？',['一','二'],1],
  [177,'identity','奔袭','自己回合内，到所有其他人距离都为一时，无视他人的防具，杀可额外指定一人。','还剩三位其他人，你到他们的距离分别为一、一、二。此时是否无视防具？',['是','否'],1],
  [239,'identity','图射','使用非装备牌指定目标后若手中无基本牌，可摸等于目标数的牌。','一张铁索指定两人，手中只有装备牌。发动可摸几张？',['零','一','二'],2],
  [206,'identity','推锋','准备阶段移去全部锋，摸其数量两倍的牌，本回合额外出杀次数等于移去的锋数。','移去两枚锋，可以多用几次杀？',['两次','四次'],0],
  [219,'identity','匡弼','甲令乙寄存至多三张牌。甲的下回合开始时甲取得这些牌，乙摸相同张数。','乙放了两张牌，甲的下回合开始时谁摸两张？',['甲','乙'],1],
  [232,'identity','通博','摸牌结束后可等量交换书。若交换后书有四种花色，则全部交给其他人。','四张书分别为黑桃、梅花、方块、梅花，需要全部交出吗？',['不用','需要'],0],
  [259,'identity','狼袭','准备阶段可以对体力不超过你的另一人造成零至两点随机伤害。','你体力二，甲二，乙三。能选择谁？',['只有甲','只有乙','甲乙均可'],0],
  [286,'identity','诱敌','对方弃掉你一张手牌。若不是黑色你摸一张，若不是杀你获得对方一张牌。','弃掉的是红桃闪，对方有牌，你获得哪些效果？',['只摸一张','只拿对方一张','两项都触发'],2],
  [90,'identity','功獒','每当其他角色死亡，你的体力上限加一，随后回一点体力。','当前体力三、上限四，另一人死亡后变为多少？',['三、五','四、五','四、四'],1],
  [129,'identity','夺刀','受到杀的伤害后可弃一张牌取走来源装备区的武器。','受到决斗伤害，来源装备了武器，可否发动？',['可以','不能'],1],
  [232,'identity','辟撰','使用黑桃牌或成为他人黑桃牌的目标时可放置书，最多四张，每张使手牌上限加一。','已经有四张书，又使用黑桃牌，还可以再放一张吗？',['不能','可以'],0],
  [259,'identity','亦算','出牌阶段限一次，自己使用的锦囊进入弃牌堆时可减一点体力上限将它取回。','本出牌阶段已发动一次，又一张决斗结算后进入弃牌堆。此次还可以取回吗？',['能','不能'],1],
  [286,'identity','断发','出牌阶段可以弃黑牌换等量新牌。该阶段总弃牌数不超过体力上限。','上限四，本阶段已用此法弃三张，最多还能弃几张？',['一','三','四'],0],
]],
['support-3',[
  [66,'identity','啖酪','成为多目标锦囊的目标之一时可摸一张，并令该牌对你无效。','决斗只指定你为目标，可以发动吗？',['可以','不可以'],1],
  [84,'identity','缓释','判定生效前，你可以让被判定者看你的手牌，并由其选你的牌来代替判定牌。','甲被判定，你发动技能，谁选替换牌？',['甲','你'],0],
  [89,'identity','应援','自己回合用过的基本或普通锦囊结算后在弃牌堆可交给其他人，每回合同名限一次。','本回合已经交过一张普通杀，第二张普通杀进入弃牌堆，可否再交给别人？',['不能','能'],0],
  [176,'identity','定品','弃掉一种本回合未使用或弃置过的类别的手牌，令受伤目标判定。黑色摸已损体力张牌，红色你翻面。','目标体力二上限四，判定黑色，目标摸几张？',['一','二','四'],1],
  [183,'identity','矢北','本回合第一次受到伤害后回复一点，以后每次受到伤害后失去一点体力。','本回合第二次受一点伤害，原体力三，结算后为几？',['二','三','一'],2],
  [94,'identity','输粮','一名角色结束阶段开始时，如果其手牌少于体力，你可弃一张粮使其摸两张。','甲三血三手牌，你有粮。在甲结束阶段开始时可以发动吗？',['不能','能'],0],
  [123,'identity','称象','受到伤害后可亮出四张牌，选择总点数不超过十三的任意张获得。','亮出九、四、五、十，哪一组可以选？',['九和五','九和四','四和十'],1],
  [125,'identity','御策','受伤后展示手牌。除非伤害来源弃一张不同类别的手牌，否则你回一点体力。','展示基本牌，对方只有基本牌。能回复吗？',['能','不能'],0],
  [182,'identity','秉壹','结束阶段展示全部手牌，同色可选至多手牌数名角色各摸一张。','两张红桃和一张方块，最多可选几人？',['零','二','三'],2],
  [207,'identity','资援','出牌阶段一次，将点数总和等于十三的手牌交给另一人令其回血。','可以赠出哪组？',['六和六','五和八','七和七'],1],
  [66,'identity','鸡肋','伤害来源本回合不能使用、打出或弃置你指定类别的手牌。','你声明基本牌，对方能打出手里的闪吗？',['能','不能'],1],
  [84,'identity','明哲','回合外因使用、打出或弃置失去红牌时可摸一张。','他人回合，你打出红桃闪，能否摸一张？',['可以','不可以'],0],
  [183,'identity','渐营','出牌阶段用牌和前一张花色或点数相同可摸一张。','前一张红桃九，这张梅花九，能否摸牌？',['可以','不可以'],0],
  [94,'identity','屯储','摸牌阶段没有粮时可多摸两张。有粮时不能使用杀。','你有一张粮，出牌阶段能否主动使用手里的杀？',['可以','不可以'],1],
  [125,'identity','峻刑','弃若干手牌后，目标弃一张类别与这些牌均不同的手牌，或翻面并摸等量牌。','你弃了基本和装备各一张，对方需弃哪类手牌才能不翻面？',['基本牌','装备牌','锦囊牌'],2],
]],
['support-2',[
  [60,'identity','谋溃','指定杀的目标后可摸一张或弃其一张；若发动且杀被闪抵消，目标反弃你一张。','已选择摸一张，目标打出闪，双方都有手牌。接下来谁弃谁的牌？',['目标弃你一张','你弃目标一张','不弃'],0],
  [178,'identity','忠勇','攻击被闪避后，你可以取回对方的闪，或把它赠给第三人。仅赠给第三人时可以追加攻击。','你选择取回闪，能否追加攻击？',['能','不能'],1],
  [214,'identity','伏骑','用牌时，其他角色到你的距离为一则不能响应。','甲到你距离二，你到甲距离一。甲是否因该技能不能响应？',['不能响应','仍可响应'],1],
  [214,'identity','骄恣','你手牌全场唯一最多时，造成及受到的伤害都加一。','你和另一人并列最多，你受到一点伤害，实际多少？',['一点','两点'],0],
  [247,'identity','凤魄','出牌阶段首张杀或决斗只指定一人时，可摸等于其方块手牌数的牌或增加等量伤害。','目标手里一张红桃两张方块，另装备一张方块。选择增加伤害，增加多少？',['一','二','三'],1],
  [247,'identity','马术','你计算到其他人的距离减一，最低为一。','双方原始距离二。你到对方、对方到你距离分别是多少？',['一、一','二、一','一、二'],2],
  [317,'identity','双刃','出牌阶段开始可拼点，未赢则结束出牌阶段。','双方点数都是八，你是否还能继续出牌？',['不能','能'],0],
  [76,'identity','援护','结束阶段放置装备到一人装备区，防具令其摸一，坐骑令其回一体力。','你将坐骑给一位受伤盟友。额外效果是？',['其摸一','其回一血','你回一血'],1],
  [71,'identity','离魂','弃牌并翻面取得男性角色手牌，出牌结束时按其当前体力归还等量牌。','原先对方四血被你拿走五张，结束出牌时他三血，你手牌充足。需还几张？',['三','四','五'],0],
  [71,'identity','闭月','你的结束阶段可以摸一张。','结束出牌后进入弃牌阶段，尚未进入结束阶段，此刻可否发动？',['能','不能'],1],
  [100,'identity','燃殇','每点火焰伤害得一个燃，结束阶段失去等于燃数量的体力。','原有一个燃，新受两点火焰伤害和一点雷电伤害。结束阶段失去体力多少？',['二','三','四'],1],
  [100,'identity','悍勇','使用南蛮入侵或万箭齐发时，体力小于游戏轮数可令伤害加一。','第四轮当前体力四，使用万箭齐发，可否加伤？',['不能','能'],0],
  [211,'identity','抚蛮','每个出牌阶段可对每名其他人赠一次杀，其使用此牌时你摸一。','甲本阶段已收一张且用掉，乙尚未收。还可赠谁？',['仅甲','甲乙都可','仅乙'],2],
  [354,'identity','执义','在一个回合使用或打出过基本牌，该回合结束阶段可选摸一张或视为使用一种本回合用过或打出过的基本牌。','他人回合只打出过普通杀，现有合法目标。除摸一张外，可以视为使用哪张？',['普通杀','酒','桃'],0],
]],
['slash-support',[
  [287,'identity','戡难','出牌阶段发动次数必须小于体力，每名对手只可拼点一次。若你赢，下一张杀加一点伤害且本阶段不能再发动。若对方赢，对方下一张杀加一点伤害。','你体力三，本阶段首次拼点你出九，对方出四。还有另一名对手可供拼点。现在谁的下一张杀加伤，你能否继续发动？',['对方，可以','你，可以','你，不可以'],2],
  [2,'kingdoms','武圣','新版国战中可把红色牌转化成普通杀，方块杀无距离限制。','你的攻击范围是一，目标距离二，无其他限制。你用哪张牌可以攻击它？',['红桃杀','方块杀','都不能'],1],
  [7,'kingdoms','集智','新版国战中使用非转化、非虚拟的锦囊即可选择摸一张。','直接使用手中实体延时锦囊，未转化，可否摸一张？',['可以','不可以'],0],
  [19,'kingdoms','裸衣','新版国战在摸牌阶段结束时可弃一张牌，本回合杀或决斗对目标的伤害加一。','正常摸二，已发动且无其他增伤，火攻原本造成一点伤害，最终造成多少？',['两点','一点'],1],
  [126,'identity','龙吟','有人在其出牌阶段使用杀时，你可弃一张牌，令这次杀不计使用次数。若杀为红色，你再摸一张。','队友出红杀，你弃一张黑牌发动，目标闪避。你摸几张，队友是否消耗一次出杀次数？',['一张，不消耗','零张，不消耗','一张，消耗'],0],
  [321,'identity','横江','每受一点伤害可令当前回合角色本回合手牌上限减一。若其弃牌阶段没弃牌，你摸一张。','甲的回合，乙对你造成一点伤害，你发动。甲在弃牌阶段弃了一张。谁减上限，你是否摸牌？',['乙，不摸','甲，不摸','甲，摸一张'],1],
  [70,'identity','龙胆','你能把杀作为闪，或把闪作为杀使用或打出。','受到攻击需要闪，手牌只有杀与桃，应选哪张来闪避？',['桃','杀','无法闪避'],1],
  [70,'identity','冲阵','龙胆把闪当杀攻击时，你可以立即获得目标一张手牌。','你用龙胆进攻，目标有一张手牌和一件装备。你能拿什么？',['仅装备','任意一张','仅手牌'],2],
  [99,'identity','困奋','结束阶段，初始必须失去一点体力后摸二，升级后可选择是否发动。','已升级，当前两点体力，选择放弃。此技能使你失去多少体力、摸几张？',['零、零','一、二','零、二'],0],
  [99,'identity','逢亮','第一次濒死时体力上限减一，体力回到二并获得挑衅。','原上限四，第一次濒死时体力为负一。技能结算后上限和体力分别是多少？',['三、一','三、二','四、二'],1],
  [68,'identity','武圣','你可将一张红色牌当杀使用或打出。','需要打出杀时，手里仅有红桃闪和梅花闪，哪张可以转化？',['只有梅花','都可以','只有红桃'],2],
  [68,'identity','单骑','准备阶段，手牌多于体力且主公不是刘备时觉醒，获得马术和怒斩。','四张手牌，体力三，主公是刘备，是否觉醒？',['不觉醒','觉醒'],0],
  [137,'identity','父魂','可把两张手牌当杀使用或打出。仅在出牌阶段以此法使用的杀造成伤害，才获得武圣和咆哮至回合结束。','自己出牌阶段用两张手牌转化成杀，对方闪避，能否获得额外技能？',['能','不能'],1],
]],
['counting',[
  [396,'identity','歃盟','出牌阶段一次，弃两张同色手牌令另一人摸二，随后自己摸三。','未发动过，手中有黑桃、梅花各一张。选择发动后自己和目标手牌数分别变化多少？',['自己加三、目标加二','自己加一、目标加二','不能发动'],1],
  [274,'identity','兴乱','出牌阶段内限一次，一张只指定一个目标的牌结算完成后可获得一张点数为六的牌。','本阶段未发动，使用一张指定两个目标的牌，最终只有一个目标受到伤害。结算后能否发动？',['能','不能'],1],
  [401,'identity','勤政','累计每用或打出三张牌得杀或闪，每五张得桃或酒，每八张得无中生有或决斗，可同时触发。','累计已十四张，在他人回合打出闪，牌堆充足。此时获得哪些牌？',['杀或闪一张，同时桃或酒一张','只有桃或酒一张','只有无中生有或决斗一张'],0],
  [293,'identity','蒺藜','每回合使用或打出第X张牌时可摸X张，X为当时攻击范围。','本回合首次用牌时攻击范围为一，已摸一张。现在攻击范围变为二，同回合第二次用牌还可摸几张？',['零','一','二'],2],
  [78,'identity','豹变','体力不超过三有挑衅，不超过二有咆哮，正好为一有神速。体力变化立即重算。','体力从一恢复到二，此时有哪些技能？',['只有挑衅','挑衅和咆哮','挑衅、咆哮和神速'],1],
]],
['legacy',[
  [59,'identity','独进','摸牌阶段可额外摸一张，每两件装备再额外摸一张，不足两件的部分忽略。','正常摸两张，装备区有三件装备，手中另有一件。选择发动后总共摸几张？',['三','四','五'],1],
  [124,'identity','精策','出牌阶段结束时，若本回合用牌张数至少等于当前体力，可摸两张。','本回合共使用两张牌，体力由三降到二，结束出牌时可以摸几张？',['零','一','二'],2],
  [93,'identity','奋音','自己回合内，用牌颜色与自己本回合上一次用牌颜色不同时，摸一张。','本回合依次使用黑、黑、红、黑四张牌，无其他摸牌效果。共摸几张？',['两张','三张','一张'],0],
  [560,'identity','千驹','受伤后，自己到其他人的距离减少已损失体力，最低为一。','自己体力上限四，当前二，未计算技能时自己到甲距离三，甲到自己距离二。发动后双方距离依次是多少？',['一和一','一和二','三和二'],1],
  [560,'identity','倾袭','每回合一次，对他人造成伤害时可令其选择弃掉四减当前距离张手牌（最少一张），或伤害加一。','本回合首次发动，未装备武器，决斗造成一点伤害，距离四。对方只有一张手牌，目标是保住体力，选哪项？',['弃一张手牌承受一点','不弃牌承受一点','不能发动'],0],
  [284,'identity','酒池','喝酒强化的杀必须实际造成伤害，才免除本回合崩坏。','用酒杀后目标完整打出所需的闪，伤害没有发生。结束阶段有其他人体力比你低，是否需要处理崩坏？',['需要','免除'],0],
  [370,'identity','伏枥','濒死时可将体力恢复到存活势力数。只有恢复后体力比其他每个活人都高，才翻面。','场上三个势力，恢复到3后还有另外一人正好3体力。是否翻面？',['翻面','不翻面'],1],
  [372,'identity','宗室','准备阶段手牌严格多于当前体力，才解除本回合出杀次数限制。','准备阶段有3张手牌，当前体力3。无武器，也没有其他技能修改限制。本出牌阶段已用一张杀，还能再用杀吗？',['能','不能'],1],
  [346,'identity','庸肆','摸牌阶段改摸存活势力数。出牌阶段结束时，若未造成伤害则补手牌至当前体力；若伤害超过一点，则手牌上限改为已损失体力。','当前三血、四体力上限，本阶段共造成两点伤害，无其他修正。手牌上限是多少？',['一','三','四'],0],
  [346,'identity','伪帝','主公可以把自己在弃牌阶段要弃置的牌交给其他存活的群势力角色，本阶段同一角色最多获得一张。','你是主公。群势力甲本阶段已经获赠一张，群势力乙存活且尚未获得牌，丙是魏势力。必须给出下一张，谁合法？',['甲','乙','丙'],1],
  [64,'identity','义从','体力大于二时自己到别人距离减一，否则别人到自己距离加一。体力正好为二，甲到你的基础距离二。','现在甲到你距离几？',['1','2','3'],2],
  [82,'identity','骁果','其他人结束阶段你可弃基本牌。对方弃装备则你摸一，否则对方受一点伤害。','你已付出代价，对方弃掉一件装备，谁摸牌？',['对方','你','都不摸'],1],
  [1,'kingdoms','仁德','出牌阶段送给其他角色第二张手牌时回复一点。','你已受伤，本阶段已送第一张。目标是立刻回血，选一项合法操作。',['继续交一张','结束阶段'],0],
  [2,'kingdoms','武圣','你可把一张红色牌当杀使用或打出。','南蛮入侵要求打出杀，手中只有一张黑色闪，装备红色坐骑。目标是避免掉血。',['放弃','以红色坐骑打出杀'],1],
  [185,'identity','明鉴','你可结束出牌阶段并把所有手牌送给一名其他角色。其下回合手牌上限和可用杀次数各加一。','甲是唯一盟友，乙是敌人。必须发动，想帮盟友增加出杀次数。',['给乙','给甲'],1],
  [189,'identity','樵拾','其他角色结束阶段，若其手牌数与你相等，可让双方各摸一张。','两人都没有手牌，能否触发？',['能','不能'],0],
  [234,'identity','观星','准备阶段看五张牌，存活人数小于四时改看三张。全部放牌堆底可在结束阶段再发动。','有四人存活，事先牌堆充足。准备阶段把三张放底两张放顶，可否额外发动？',['能','不能'],1],
  [263,'identity','强袭','每个出牌阶段可对每名其他人发动一次。支付一点体力或一张武器，攻击范围内的目标受一点伤害。','甲乙均在范围内，本阶段已对甲发动，代价充足。哪一目标仍合法？',['甲','乙','都不合法'],1],
]],
])
const args=process.argv.slice(2)
const live=args.includes('--live')
const batchArg=args.filter(a=>a.startsWith('--batch='))
const batch=batchArg.length?batchArg[0].slice('--batch='.length):'legacy'
if(!batches.has(batch)||batchArg.length>1||args.some(a=>a!=='--live'&&!a.startsWith('--batch=')))
  throw new Error('Usage: node scripts/mobile-samples.mjs [--live] [--batch='+[...batches.keys()].join('|')+']')
const probes=batches.get(batch)
const lock=new URL('./mobile-samples.json.lock',file)
if(live)mkdirSync(lock)
try{
const record=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{model,attempts:0,inputTokens:0,outputTokens:0,checks:[]}
const counters=['attempts','inputTokens','outputTokens']
const zero=()=>({attempts:0,inputTokens:0,outputTokens:0})
// Existing totals before batches were introduced all belong to legacy.
record.batches??={legacy:Object.fromEntries(counters.map(k=>[k,record[k]]))}
const budget=record.batches[batch]??=zero()
const reservePerAttempt=12000
const maxQuizAttempts=20-2 // Leave two requests for live engine decisions.
// A missing result remains charged to the original batch. Never report a
// reservation as actual provider usage or discard it when a later retry succeeds.
for(const [name,ledger] of Object.entries(record.batches)){
  const known=record.checks.filter(c=>(c.batch??'legacy')===name).length
  if(known>ledger.attempts)throw new Error('Missing Flash attempts')
  if(known<ledger.attempts){
    ledger.unmeteredAttempts=ledger.attempts-known
    ledger.reservedInputTokens=ledger.unmeteredAttempts*reservePerAttempt
  }
}
for(const key of counters){
  const values=Object.values(record.batches).map(b=>b[key])
  if(values.some(n=>!Number.isSafeInteger(n)||n<0)||values.reduce((a,b)=>a+b,0)!==record[key])
    throw new Error('Invalid Flash usage ledger')
}
const save=()=>{
  const tmp=new URL('./mobile-samples.json.tmp',file)
  writeFileSync(tmp,JSON.stringify(record,null,2)+'\n')
  renameSync(tmp,file)
}
for(const [id,mode,skill,rule,question,choices,expected] of probes){
  const prompt='独立判断这道桌游题，仅返回选项序号（从0开始），不写解释。\n'+rule+'\n'+question+'\n'+choices.map((s,i)=>i+' '+s).join('\n')
  const hash=createHash('sha256').update(model+prompt).digest('hex')
  const cached=record.checks.find(c=>c.hash===hash)
  if(cached){cached.passed=cached.answer===expected;continue}
  if(!live||budget.attempts>=maxQuizAttempts||budget.inputTokens+(budget.reservedInputTokens??0)+reservePerAttempt>120000)break
  const workspace=mkdtempSync(join(tmpdir(),'ink-sample-'))
  try {
    const gateway=resolveGatewayConfig(process.env)
    const cli=resolveClaudeExecutable()
    const env=buildClaudeEnvironment({sourceEnv:process.env,gateway,workspace})
    for(const d of [env.HOME,env.TEMP,env.CLAUDE_CONFIG_DIR])mkdirSync(d,{recursive:true})
    record.attempts++
    budget.attempts++
    budget.unmeteredAttempts=(budget.unmeteredAttempts??0)+1
    budget.reservedInputTokens=budget.unmeteredAttempts*reservePerAttempt
    record.unmetered=true
    save()
    const run=spawnSync(cli,buildClaudeArgs(model),{env,cwd:workspace,input:prompt,encoding:'utf8',timeout:100000,windowsHide:true,maxBuffer:16*1024*1024})
    if(run.status!==0)throw run.error??new Error('cli_error')
    const verified=parseClaudeStream(run.stdout,model,[gateway.credential,prompt])
    const result=run.stdout.trim().split(/\r?\n/).map(s=>JSON.parse(s)).find(e=>e.type==='result')
    const usage=result.modelUsage[model]
    const input=usage.inputTokens+(usage.cacheReadInputTokens??0)+(usage.cacheCreationInputTokens??0)
    if(!Number.isSafeInteger(input)||input<=0||!Number.isSafeInteger(usage.outputTokens))throw new Error('no_usage')
    const answer=/^\d$/.test(verified.text.trim())?Number(verified.text.trim()):null
    record.inputTokens+=input
    record.outputTokens+=usage.outputTokens
    budget.inputTokens+=input
    budget.outputTokens+=usage.outputTokens
    if(--budget.unmeteredAttempts)budget.reservedInputTokens=budget.unmeteredAttempts*reservePerAttempt
    else {
      delete budget.unmeteredAttempts
      delete budget.reservedInputTokens
    }
    delete record.unmetered
    record.checks.push({batch,id,mode,skill,hash,model:verified.model,inputTokens:input,outputTokens:usage.outputTokens,answer,passed:answer===expected})
    save()
  }catch(e){
    console.error('Flash 未完成',id,e.code??'cli_or_usage_error')
    process.exitCode=1
    break
  }finally{
    rmSync(workspace,{recursive:true,force:true})
  }
}
console.log({batch,budget,attempts:record.attempts,inputTokens:record.inputTokens,outputTokens:record.outputTokens,passed:record.checks.filter(s=>s.passed).length,cachedResults:record.checks.length})
}finally{
  if(live)rmdirSync(lock)
}
