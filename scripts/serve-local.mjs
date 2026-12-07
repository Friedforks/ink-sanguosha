import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const path=name=>fileURLToPath(new URL(name,import.meta.url));
const secret=path('../.dev.vars');
const args=['--import',new URL('./sites-env.mjs',import.meta.url).href,path('../node_modules/wrangler/bin/wrangler.js'),'dev','--config','dist/server/wrangler.json','--local','--persist-to','.wrangler/state','--ip','127.0.0.1','--inspector-port','0',...(existsSync(secret)?['--env-file',secret]:[]),...process.argv.slice(2)];
const child=spawnSync(process.execPath,args,{stdio:'inherit'});
if(child.error)throw child.error;
process.exitCode=child.status??1;
