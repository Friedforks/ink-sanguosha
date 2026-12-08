// Rule transitions are synchronous. Scope a source only while one transition
// is on the JS call stack; network I/O and other rooms never share its tape.
const systemWord=()=>crypto.getRandomValues(new Uint32Array(1))[0]
let source=systemWord
export function secureRuleWord(){return source()}
export function withRuleWords<T>(next:()=>number,step:()=>T):T{
  const previous=source
  source=next
  try{return step()}finally{source=previous}
}
export function recordRuleWords<T>(step:()=>T){
  const words:number[]=[]
  const next=source
  const result=withRuleWords(()=>{const value=next();words.push(value);return value},step)
  return {words,result}
}
export function replayRuleWords<T>(words:readonly number[],step:()=>T):T{
  let i=0
  const result=withRuleWords(()=>{
    const word=words[i++]
    if(!Number.isInteger(word)||word<0||word>0xffffffff)throw Error('随机数记录缺失或无效')
    return word
  },step)
  if(i!==words.length)throw Error('随机数记录与规则消耗量不一致')
  return result
}
