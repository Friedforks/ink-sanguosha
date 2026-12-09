import { fail, seal, seatKeyScope, unseal } from './models'
import { effectiveCipher, type Room, type Seat } from './room'
import { vaultPut } from './credential-vault'

function namesForSeats(
  source: string,
  count: number,
  used: Set<string>,
): string[] {
  const suffix = /[0-9０-９]+$/u.exec(source)
  if (!suffix) return Array<string>(count).fill(source)

  const prefix = source.slice(0, suffix.index)
  const digits = suffix[0]
  const fullWidth = /[０-９]$/u.test(digits)
  let counter = BigInt(digits.normalize('NFKC'))
  const result: string[] = []
  while (result.length < count) {
    counter += BigInt(1)
    let next = counter.toString().padStart(digits.length, '0')
    if (fullWidth)
      next = next.replace(/[0-9]/g, (ch) =>
        String.fromCharCode(ch.charCodeAt(0) + 0xfee0),
      )
    const name = prefix + next
    if (used.has(name)) continue
    used.add(name)
    result.push(name)
  }
  return result
}

export async function fillModelSeats(
  room: Room,
  owner: string,
  index: number,
  master: string,
) {
  if (room.phase !== 'lobby') fail('开局后已锁定座位。', 409)
  const source = room.seats[index]
  const config = source.ai
  if (source.kind !== 'model' || source.owner !== owner || !effectiveCipher(room, index))
    fail('请选择自己已连接的模型席位。', 403)

  const empty = room.seats.flatMap((s, i) => (s.kind === 'empty' ? [i] : []))
  if (!empty.length) return
  const used = new Set([
    ...Object.values(room.members),
    ...room.seats.map((s) => s.name),
  ])
  const names = namesForSeats(source.name, empty.length, used)
  const key = await unseal(
    master,
    seatKeyScope(room.code, index, owner),
    effectiveCipher(room, index),
  )
  // Bind every copy to its own seat; no credential crosses the client boundary.
  const copies = await Promise.all(
    empty.map(
      async (seat, i): Promise<Seat> => {
        const scope = seatKeyScope(room.code, seat, owner)
        return {
          kind: 'model',
          owner,
          name: names[i],
          ai: {
            ...config!,
            calls: 0,
            // Copies follow the same rule as the source seat: memory-only
            // unless the provider opted into cross-restart persistence.
            cipher: vaultPut(scope, await seal(master, scope, key), config!.keepForRematch === true),
          },
        }
      },
    ),
  )
  empty.forEach((seat, i) => {
    room.seats[seat] = copies[i]
  })
}
