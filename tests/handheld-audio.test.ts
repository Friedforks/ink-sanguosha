import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deflateRawSync, crc32 } from 'node:zlib'
import { HandheldAudio } from '../app/game-ui/handheld-audio'
import manifest from '../lib/handheld-audio.json'

function archive(files: { name: string; text: string; method: 0 | 8 }[]) {
  const locals: Buffer[] = [],
    central: Buffer[] = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name),
      bytes = Buffer.from(file.text)
    const compressed = file.method === 8 ? deflateRawSync(bytes) : bytes
    const head = Buffer.alloc(30),
      dir = Buffer.alloc(46)
    head.writeUInt32LE(0x04034b50)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(file.method, 8)
    head.writeUInt32LE(crc32(bytes), 14)
    head.writeUInt32LE(compressed.length, 18)
    head.writeUInt32LE(bytes.length, 22)
    head.writeUInt16LE(name.length, 26)
    dir.writeUInt32LE(0x02014b50)
    dir.writeUInt16LE(20, 6)
    dir.writeUInt16LE(file.method, 10)
    dir.writeUInt32LE(crc32(bytes), 16)
    dir.writeUInt32LE(compressed.length, 20)
    dir.writeUInt32LE(bytes.length, 24)
    dir.writeUInt16LE(name.length, 28)
    dir.writeUInt32LE(offset, 42)
    locals.push(head, name, compressed)
    central.push(dir, name)
    offset += head.length + name.length + compressed.length
  }
  const data = Buffer.concat(central),
    end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(data.length, 12)
  end.writeUInt32LE(offset, 16)
  return new Blob([new Uint8Array(Buffer.concat([...locals, data, end]))])
}
const name = (slot: string) =>
  manifest.tracks.find((x) => x.slot === slot)!.entry

test('按官方 APK 目录按需读取大厅、战场和技能，兼容存储与 DEFLATE', async () => {
  const file = archive([
    { name: 'unrelated/asset', text: 'unused', method: 0 },
    { name: name('lobby'), text: 'outside', method: 0 },
    { name: name('battle'), text: 'inside', method: 8 },
    { name: name('fx:skill:观星'), text: 'stargaze', method: 8 },
  ])
  const pack = await HandheldAudio.open(file)
  assert.equal(pack.size, 3)
  assert.equal(new TextDecoder().decode(await pack.read('battle')), 'inside')
  assert.equal(new TextDecoder().decode(await pack.read('lobby')), 'outside')
  assert.equal(
    new TextDecoder().decode(await pack.read('fx:skill:观星')),
    'stargaze',
  )
  assert.equal(pack.title('unrelated/asset'), undefined)
  assert.equal(
    new Set(manifest.tracks.map((t) => t.slot)).size,
    manifest.tracks.length,
  )
})

test('拒绝无资源的安装包、截断的 ZIP 与溢出目录', async () => {
  await assert.rejects(HandheldAudio.open(new Blob(['short'])))
  const file = archive([{ name: name('lobby'), text: 'only', method: 0 }])
  await assert.rejects(HandheldAudio.open(file), /配乐/)
  await assert.rejects(HandheldAudio.open(file.slice(0, -2)))
  const bytes = await file.arrayBuffer()
  new DataView(bytes).setUint32(bytes.byteLength - 6, 0xffffffff, true)
  await assert.rejects(HandheldAudio.open(new Blob([bytes])))
})
