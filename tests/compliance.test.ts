import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))

const banned = [/\.apk/i, /music\.163/, /sanguosha\.cn\/pc/, /手杀/, /游卡原声/]
// Rules references to the official rulebook pages are allowed outside audio UI.
const audioFiles = [
  'app/game-ui/background-music.tsx',
  'app/game-ui/score-player.ts',
  'app/game-ui/battle-audio.ts',
  'app/game-ui/background-music.css',
]

test('公开版不包含官方安装包或原声集成代码', () => {
  for (const relative of audioFiles) {
    const source = readFileSync(root + relative, 'utf8')
    for (const pattern of banned) {
      assert.doesNotMatch(source, pattern, `${relative} 包含被禁止的引用 ${pattern}`)
    }
  }
  // The deleted modules must not exist.
  for (const relative of [
    'app/game-ui/official-score.tsx',
    'app/game-ui/use-handheld-source.ts',
    'app/game-ui/handheld-audio.ts',
    'lib/handheld-audio.json',
    'tests/handheld-audio.test.ts',
    'tests/browser/handheld-score.py',
    'tests/browser/official-score.py',
  ]) {
    assert.throws(() => readFileSync(root + relative), relative + ' 仍存在')
  }
})

test('公开版文档声明仅原创/本地音频且无外部曲集外链', () => {
  for (const relative of ['README.md', 'THIRD_PARTY_NOTICES.md']) {
    const source = readFileSync(root + relative, 'utf8')
    assert.doesNotMatch(source, /music\.163/, relative)
    assert.match(source, /官方安装包/, relative)
  }
})
