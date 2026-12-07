import manifest from '../../lib/handheld-audio.json'

type Track = { slot: string; entry: string; title: string }
type Member = {
  offset: number
  compressed: number
  size: number
  method: number
}
const u16 = (v: DataView, n: number) => v.getUint16(n, true)
const u32 = (v: DataView, n: number) => v.getUint32(n, true)
const invalid = () =>
  new Error('无法识别安装包。请选择手游官网的完整 Android APK 文件。')
const maxClip = 48 * 1024 * 1024
export const handheldDownload = manifest.download
export const handheldVersion = manifest.version

/** The directory and the selected sound are read via slices. The APK is never uploaded. */
export class HandheldAudio {
  private constructor(
    private file: Blob,
    private tracks: Map<string, { track: Track; member: Member }>,
  ) {}

  static async open(file: Blob): Promise<HandheldAudio> {
    const tail = new DataView(await file.slice(-65557).arrayBuffer())
    let end = tail.byteLength - 22
    while (
      end >= 0 &&
      !(
        u32(tail, end) === 0x06054b50 &&
        end + 22 + u16(tail, end + 20) === tail.byteLength
      )
    )
      end--
    if (end < 0 || u16(tail, end + 4) !== 0 || u16(tail, end + 6) !== 0)
      throw invalid()
    const offset = u32(tail, end + 16),
      length = u32(tail, end + 12)
    if (length > 48 * 1024 * 1024 || offset + length > file.size)
      throw invalid()
    const directory = new DataView(
      await file.slice(offset, offset + length).arrayBuffer(),
    )
    const wanted = new Set(manifest.tracks.map((t) => t.entry))
    const found = new Map<string, Member>()
    const decoder = new TextDecoder()
    for (let cursor = 0; cursor < directory.byteLength; ) {
      if (
        cursor + 46 > directory.byteLength ||
        u32(directory, cursor) !== 0x02014b50
      )
        throw invalid()
      const nameLength = u16(directory, cursor + 28)
      const next =
        cursor +
        46 +
        nameLength +
        u16(directory, cursor + 30) +
        u16(directory, cursor + 32)
      if (next > directory.byteLength) throw invalid()
      const name = decoder.decode(
        new Uint8Array(directory.buffer, cursor + 46, nameLength),
      )
      if (wanted.has(name) && !(u16(directory, cursor + 8) & 1)) {
        const member = {
          offset: u32(directory, cursor + 42),
          compressed: u32(directory, cursor + 20),
          size: u32(directory, cursor + 24),
          method: u16(directory, cursor + 10),
        }
        if (
          member.size > 0 &&
          member.size <= maxClip &&
          member.compressed <= maxClip &&
          [0, 8].includes(member.method)
        )
          found.set(name, member)
      }
      cursor = next
    }
    const tracks = new Map<string, { track: Track; member: Member }>()
    for (const track of manifest.tracks) {
      const member = found.get(track.entry)
      if (member) tracks.set(track.slot, { track, member })
    }
    if (!tracks.has('lobby') || !tracks.has('battle'))
      throw new Error(
        '该文件没有可识别的手杀大厅和对局配乐。已核对版本为 ' +
          manifest.version +
          '。',
      )
    return new HandheldAudio(file, tracks)
  }

  get size() {
    return this.tracks.size
  }
  title(slot: string) {
    return this.tracks.get(slot)?.track.title
  }
  async read(slot: string): Promise<ArrayBuffer> {
    const item = this.tracks.get(slot)
    if (!item) throw new Error('安装包中没有这段声音')
    const m = item.member
    const head = new DataView(
      await this.file.slice(m.offset, m.offset + 30).arrayBuffer(),
    )
    if (head.byteLength !== 30 || u32(head, 0) !== 0x04034b50) throw invalid()
    const start = m.offset + 30 + u16(head, 26) + u16(head, 28)
    if (start + m.compressed > this.file.size) throw invalid()
    const data = this.file.slice(start, start + m.compressed)
    if (m.method === 0 && m.size === data.size) return data.arrayBuffer()
    if (m.method !== 8) throw invalid()
    const stream = data
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'))
      .getReader()
    const clip = new Uint8Array(m.size)
    let position = 0
    try {
      while (true) {
        const part = await stream.read()
        if (part.done) break
        if (position + part.value.length > clip.length) {
          await stream.cancel()
          throw invalid()
        }
        clip.set(part.value, position)
        position += part.value.length
      }
      if (position !== clip.length) throw invalid()
      return clip.buffer
    } finally {
      stream.releaseLock()
    }
  }
}
