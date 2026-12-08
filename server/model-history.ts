import type { MemoryRow } from '../game/match-memory'

export const publicHistoryFormat = '按时间先后。字符串=公开战报；公开事件=[类型,说明,发起席,目标席,步骤,出牌编号,附加字段]，空位表示无。reveal=[reveal,原因,席位与结果,牌面]；chat=[chat,序号,席,昵称,发言者类型,原文,时间,提及席,提及昵称]。'
export const historyFormat = publicHistoryFormat + '数字开头为该席私有记录：[席,decision,提示,选择,曾见资料]、[席,hand,获得,离开]、[席,look,内容,原因,所见部位]。'

/** Pack only the already visibility-filtered journal. Encoding each row independently
 * keeps the serialized prefix stable as the game appends more turns. */
export function compactHistory(rows: readonly MemoryRow[]) {
  return rows.map(row => {
    if (row[0] !== -1) return row
    switch (row[1]) {
      case 'log': return row[2]
      case 'reveal': return row.slice(1)
      case 'chat': {
        const m = row[2]
        return ['chat', m.seq, m.seat, m.name, m.kind, m.text, m.at, m.mentions, m.mentionNames]
      }
      case 'event': {
        const { type, label, from, to, stage, playId, ...details } = row[2]
        const cells = [type, label, from, to, stage, playId, Object.keys(details).length ? details : undefined]
        while (cells.length > 2 && cells.at(-1) === undefined) cells.pop()
        return cells
      }
      default: return row
    }
  })
}
