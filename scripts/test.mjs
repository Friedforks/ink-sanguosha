import '../backend/public-placeholders.mjs'
import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
const files=['game','tests'].flatMap(dir=>readdirSync(dir,{recursive:true}).filter(f=>f.endsWith('.test.ts')).map(f=>dir+'/'+f));
const result=spawnSync(process.execPath,['--import','tsx','--test',...files],{stdio:'inherit'});
if(result.error)throw result.error;
process.exitCode=result.status??1;
