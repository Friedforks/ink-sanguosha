// Both UI builds embed only the files they actually ship. Plain Node/tsx tests
// use the same discovery path. A source-only checkout has no private assets.
export function portraitFiles(directory = 'public/assets/heroes') {
  const fs = globalThis.process?.getBuiltinModule?.('node:fs')
  if (!fs?.existsSync(directory)) return []
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^[0-9a-f]+(?:-[0-9a-f]+)*\.webp$/.test(entry.name))
    .map(entry => entry.name)
    .sort()
}
