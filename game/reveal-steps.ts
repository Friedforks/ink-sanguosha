import type { RevealStep } from './reveals'

export const revealStepName: Record<RevealStep, string> = {
  judge: '翻判定牌',
  replace: '改判',
  result: '判定结果',
  show: '亮牌',
  pick: '获得',
  discard: '弃置',
  use: '使用',
  respond: '响应',
  resolve: '开始判定',
}
