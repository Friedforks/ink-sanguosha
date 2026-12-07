import { boardFixture } from '../board-fixture'
import { give } from '../../game/card-test-support'
import { remove } from '../../game/shared'
import { project } from '../../server/room'

const room = boardFixture().read(),
  game = room.game!,
  owner = game.players[1]
const original = owner.judge[0]
remove(game, original)
game.discard.push(original)
const converted = give(game, 1, '闪', 'judge', '方块')
owner.flags.delayedAs = { [converted]: '乐不思蜀' }
give(game, 1, '赤兔', 'equip')
give(game, 1, '的卢', 'equip')
owner.name = '山河夜话很长的测试昵称'
console.log(JSON.stringify({ room: project(room, 'seat0', undefined) }))
