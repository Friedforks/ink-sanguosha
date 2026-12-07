import type { Layout } from '../../game/skill-ui'

export type StarZone = keyof Layout
export function moveStar(
  layout: Layout,
  id: number,
  zone: StarZone,
  anchor?: number,
  after = false,
): Layout {
  if (id === anchor || ![...layout.top, ...layout.bottom].includes(id))
    return layout
  const next = {
    top: layout.top.filter((card) => card !== id),
    bottom: layout.bottom.filter((card) => card !== id),
  }
  const at = anchor === undefined ? -1 : next[zone].indexOf(anchor)
  next[zone].splice(at < 0 ? next[zone].length : at + Number(after), 0, id)
  return next
}
