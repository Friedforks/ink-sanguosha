import {existsSync,readdirSync,writeFileSync,readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
function run(command,args,capture=false){
 const result=spawnSync(command,args,{stdio:capture?'pipe':'inherit',encoding:'utf8',shell:false});
 if(result.error||result.status!==0){if(capture)process.stderr.write(result.stderr||'');throw result.error??new Error('进程退出 '+result.status);}
 return result.stdout??'';
}
const npm=process.platform==='win32'?'npm.cmd':'npm';
function npmRun(args){
 if(process.platform==='win32')run(process.env.ComSpec??'cmd.exe',['/d','/c',npm,...args]);
 else run(npm,args);
}
if(!existsSync('node_modules/vinext'))npmRun(['ci','--no-audit','--no-fund']);
if(!existsSync('.dev.vars'))writeFileSync('.dev.vars','ROOM_KEY_ENCRYPTION='+randomBytes(32).toString('base64')+'\n',{mode:0o600,flag:'wx'});
npmRun(['run','build']);
const wrangler=['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config','dist/server/wrangler.json','--persist-to','.wrangler/state'];
for(const file of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()){
 const source=readFileSync('drizzle/'+file,'utf8');
 const marker='ink_migration_'+file.replace(/[^a-z0-9_]/ig,'_');
 const result=JSON.parse(run(process.execPath,[...wrangler,'--json','--command',"SELECT name FROM sqlite_master WHERE name='"+marker+"'"],true));
 if(result[0]?.results?.length)continue;
 // The first release can also open a DB provisioned with the Sites migration tooling.
 const existing=JSON.parse(run(process.execPath,[...wrangler,'--json','--command',"SELECT name FROM sqlite_master WHERE name='rooms'"],true))[0]?.results?.length;
 if(!existing||!source.includes('CREATE TABLE `rooms`'))run(process.execPath,[...wrangler,'--file','drizzle/'+file]);
 run(process.execPath,[...wrangler,'--command','CREATE TABLE IF NOT EXISTS '+marker+' (done INTEGER)']);
}
npmRun(['start']);
