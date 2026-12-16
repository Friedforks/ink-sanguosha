export const effortLabels = {
  auto: '模型默认', none: '关闭思考', minimal: '极低', low: '低', medium: '中', high: '高', xhigh: '很高', max: '最高',
} as const;
export type Effort = keyof typeof effortLabels;
export type ModelChoice = { id:string; name:string; efforts:Effort[] };
import {inverseModel, inverseProvider} from './inverse-model'
export const defaultModels:Record<string,string> = {
  [inverseProvider]:inverseModel,
  localrl:'ink-rl-v2',deepseek:'deepseek-flash',openai:'gpt-6-luna',openrouter:'openrouter/auto',gemini:'gemini-4-hydrogen',custom:'',
};
export const defaultEffort = (provider:string):Effort => provider === inverseProvider || provider === 'deepseek' || provider === 'localrl' ? 'none' : 'auto';

export function knownEfforts(provider:string, id:string):Effort[] {
  if(provider===inverseProvider||provider==='localrl')return ['none'];
  const model=id.toLowerCase().replace(/^models\//,'');
  if(provider==='deepseek')return ['none','auto','low','high','max'];
  if(provider==='gemini'){
    if(/^gemini-4-(?:neon|hydrogen)/.test(model))return ['auto','low','medium','high','xhigh'];
    if(/^gemini-3(?:\.1)?-pro/.test(model))return ['auto','low','high'];
    if(/^gemini-3(?:\.1)?-flash/.test(model))return ['auto','minimal','low','medium','high'];
    if(/^gemini-(?:3|4)/.test(model))return ['auto','low','medium','high'];
    if(/^gemini-2\.5/.test(model))return /pro/.test(model)?['auto','low','medium','high']:['auto','none','low','medium','high'];
    return ['auto'];
  }
  if(provider==='openai'){
    if(/(?:-pro|chat-latest)/.test(model)||/^o1-(?:mini|preview)/.test(model))return ['auto'];
    if(/^gpt-(?:6-luna|6\.1-terra|5\.6(?:-|$))/.test(model))return ['auto','none','low','medium','high','xhigh','max'];
    if(/^gpt-6\.2-(?:astra|sol)/.test(model))return ['auto','low','medium','high','xhigh','max'];
    if(/^gpt-5\.[45](?:$|-20)/.test(model))return ['auto','none','low','medium','high','xhigh'];
    if(/^gpt-5(?:-(?:mini|nano))?(?:$|-20)/.test(model))return ['auto','minimal','low','medium','high'];
    if(/^gpt-5\.[12](?:$|-20)/.test(model))return ['auto','none','low','medium','high',...(model.startsWith('gpt-5.2')?['xhigh' as const]:[])];
    if(/^(?:o[134](?:-|$)|gpt-[56](?:\.|-|$))/.test(model))return ['auto','low','medium','high'];
    return ['auto'];
  }
  if(provider==='custom'||provider==='openrouter')return ['auto','low','medium','high'];
  return ['auto'];
}
export function isEffort(value:unknown):value is Effort{
  return typeof value==='string' && Object.hasOwn(effortLabels,value);
}
export function modelWaitMs(effort?:Effort, provider?:string){
  if(provider==='localrl')return 15000;
  if(effort==='auto'&&provider==='deepseek')return 90000;
  switch(effort){
    case 'minimal':case 'low': return 45000;
    case 'medium':return 65000;
    case 'high':return 90000;
    case 'xhigh':case 'max':return 150000;
    default:return 27000;
  }
}
