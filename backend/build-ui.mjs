import {writeFileSync} from 'node:fs'
import {uiVersion} from './ui-version.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

const root = fileURLToPath(new URL('../', import.meta.url))
const data = path.resolve(root, process.env.INK_DATA_DIR || '.ink-server')
const version=uiVersion(root)
await build({
  configFile:false,
  root:path.join(root, 'backend/browser'),
  publicDir:path.join(root, 'public'),
  css:{postcss:root},
  plugins:[react()],
  build:{outDir:path.join(data, 'ui'), emptyOutDir:false},
})

writeFileSync(path.join(data,'ui-version'),version)
