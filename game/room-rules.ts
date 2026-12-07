export const roles = ['主公', '忠臣', '反贼', '内奸'] as const
export type Role = (typeof roles)[number]
export type RoleCounts = Record<Role, number>
export type DraftMode = 'random' | 'free'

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
