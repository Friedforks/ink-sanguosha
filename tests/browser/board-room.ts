import { createInterface } from 'node:readline'
import { boardFixture } from '../board-fixture'
import { handleTable } from '../../server/table'
import { TableError } from '../../server/models'

let fixture = boardFixture()
for await (const line of createInterface({ input: process.stdin })) {
  try {
    const { uid = 'seat0', op, ...data } = JSON.parse(line)
    if (op === 'reset') fixture = boardFixture()
    if (op === 'turnCard')
      fixture.read().game!.players[1].flags.flipped =
        !fixture.read().game!.players[1].flags.flipped
    const room = await handleTable(
      fixture.store,
      uid,
      {
        code: 'BOARDX',
        ...data,
        op: op === 'reset' || op === 'turnCard' ? 'state' : op,
      },
      { master: '' },
    )
    console.log(JSON.stringify({ room }))
  } catch (err) {
    console.log(
      JSON.stringify({
        error: err instanceof Error ? err.message : String(err),
        status: err instanceof TableError ? err.status : 500,
      }),
    )
  }
}
