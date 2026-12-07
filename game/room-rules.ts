export const roles = ['主公', '忠臣', '反贼', '内奸'] as const
export type Role = (typeof roles)[number]
export type RoleCounts = Record<Role, number>
export type DraftMode = 'random' | 'free'
export type TableMode = 'identity' | 'military8' | 'kingdoms'
export const tableModes = { identity:'经典身份', military8:'八人军争', kingdoms:'经典国战' } as const

export function validModeSize(mode: TableMode, size: number) {
  return Number.isInteger(size) && (mode === 'military8' ? size === 8 : size >= (mode === 'kingdoms' ? 4 : 5) && size <= 8)
}

const composition: Record<number, RoleCounts> = {
  5: { 主公: 1, 忠臣: 1, 反贼: 2, 内奸: 1 },
  6: { 主公: 1, 忠臣: 1, 反贼: 3, 内奸: 1 },
  7: { 主公: 1, 忠臣: 2, 反贼: 3, 内奸: 1 },
  8: { 主公: 1, 忠臣: 2, 反贼: 4, 内奸: 1 },
}

export function roleCounts(size: number): RoleCounts {
  if (!Object.hasOwn(composition, size))
    throw new Error('身份场需要 5 至 8 名玩家')
  return { ...composition[size] }
}

export function roleDeck(size: number): Role[] {
  const counts = roleCounts(size)
  return roles.flatMap((role) => Array<Role>(counts[role]).fill(role))
}
