import {createHash} from 'node:crypto'
import {existsSync,readdirSync,statSync} from 'node:fs'
import path from 'node:path'

// Include asset names so a removed image invalidates an older build, too.
export function uiVersion(root) {
  const digest=createHash('sha256')
  function add(rel) {
    const file=path.join(root,rel)
    if(!existsSync(file))return
    const stat=statSync(file)
    if(stat.isDirectory()){
      for(const name of readdirSync(file).sort())add(path.join(rel,name))
    }else if(!/\.test\.[cm]?[jt]sx?$/.test(rel)){
      digest.update(rel+'\0'+stat.size+'\0'+stat.mtimeMs+'\n')
    }
  }
  for(const rel of ['backend/browser','backend/build-ui.mjs','backend/ui-version.mjs','app','components','game','hooks','lib','public','styles','server','package-lock.json','postcss.config.mjs','tsconfig.json'])add(rel)
  return digest.digest('hex')
}

