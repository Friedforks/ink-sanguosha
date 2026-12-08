import {readFileSync,statSync} from 'node:fs'
import {verifyRuleFile} from './rule-journal'
const filename=process.argv[2]
try{
  if(!filename||statSync(filename).size>96*1024*1024)throw Error('需要一份 96 MiB 以内的规则日志文件。')
  const result=verifyRuleFile(JSON.parse(readFileSync(filename,'utf8')))
  console.log(JSON.stringify(result,null,2))
}catch(e){
  console.error(e instanceof Error?e.message:'校验失败')
  process.exitCode=1
}
