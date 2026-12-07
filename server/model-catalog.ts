import { isEffort, knownEfforts, type Effort, type ModelChoice } from '../lib/model-config';
import { fail, presets } from './models';

interface ModelRow {
  id?:string; name?:string; display_name?:string; displayName?:string;
  output_modalities?:string[]; architecture?:{output_modalities?:string[]};
  supportedGenerationMethods?:string[]; supported_parameters?:string[];
  effort?:{supported_levels?:string[]}; reasoning?:{mandatory?:boolean;supported_efforts?:string[]};
}
const presetHosts:Record<string,string> = {
  deepseek:'https://api.deepseek.com/models', openai:'https://api.openai.com/v1/models',
  openrouter:'https://openrouter.ai/api/v1/models/user', gemini:'https://generativelanguage.googleapis.com/v1beta/models',
};
function choice(row:ModelRow,provider:string):ModelChoice|null {
  const id=(provider==='gemini'?row.name?.replace(/^models\//,''):row.id)?.trim();
  if(!id||id.length>150)return null;
  const outputs=row.output_modalities??row.architecture?.output_modalities;
  if(outputs&&!outputs.includes('text'))return null;
  if(provider==='gemini'&&row.supportedGenerationMethods&&!row.supportedGenerationMethods.includes('generateContent'))return null;
  if((provider==='openai'||provider==='gemini') && /(?:embed|moderation|image|realtime|audio|transcrib|tts|whisper|sora|codex|deep-research|computer-use|instruct|davinci|babbage|robotics|veo|imagen|aqa)/i.test(id))return null;
  let efforts=knownEfforts(provider,id);
  if(provider==='deepseek'&&row.effort?.supported_levels)efforts=['none','auto',...row.effort.supported_levels.filter(isEffort)];
  if(provider==='openrouter'){
    if(row.reasoning?.supported_efforts)efforts=['auto',...row.reasoning.supported_efforts.filter(isEffort)];
    else if(!row.supported_parameters?.some(p=>p==='reasoning'||p==='reasoning_effort'))efforts=['auto'];
    if(row.reasoning?.mandatory)efforts=efforts.filter(e=>e!=='none');
  }
  return {id,name:row.display_name||row.displayName||(provider==='openrouter'?row.name:undefined)||id,efforts:[...new Set<Effort>(efforts)]};
}

export async function listModels(provider:unknown, key:unknown, request:typeof fetch=fetch):Promise<ModelChoice[]>{
  if(typeof provider!=='string'||!Object.hasOwn(presetHosts,provider)||!Object.hasOwn(presets,provider))fail('请选择支持拉取列表的官方平台。');
  if(typeof key!=='string'||!key.trim()||key.length>4096)fail('请先输入此平台的 API Key。');
  const headers=new Headers({Accept:'application/json'});
  if(provider==='gemini')headers.set('x-goog-api-key',key.trim());
  else headers.set('Authorization','Bearer '+key.trim());
  const base=presetHosts[provider], models=new Map<string,ModelChoice>(), seen=new Set<string>();
  let page='';
  do{
    const u=new URL(base);
    if(provider==='gemini'){u.searchParams.set('pageSize','1000');if(page)u.searchParams.set('pageToken',page);}
    let response:Response;
    try{response=await request(u.toString(),{method:'GET',headers,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});}
    catch{fail('连接模型目录失败，请重试。',502);}
    if(!response.ok){
      if([401,403].includes(response.status))fail('平台拒绝了这把 Key，请检查密钥和模型列表权限。',400);
      if(response.status===429)fail('平台请求过于频繁，请稍后再试。',429);
      fail('模型目录暂时不可用（HTTP '+response.status+'）。',502);
    }
    let data:{models?:ModelRow[];data?:ModelRow[];nextPageToken?:string};
    try{data=await response.json() as typeof data;}catch{fail('平台返回了无法读取的模型目录。',502);}
    const rows=provider==='gemini'?data?.models:data?.data;
    if(!Array.isArray(rows))fail('平台返回了无法读取的模型目录。',502);
    for(const row of rows){if(row&&typeof row==='object'){const item=choice(row,provider);if(item)models.set(item.id,item);}}
    page=provider==='gemini'?(data.nextPageToken??''):'';
    if(page&&(seen.has(page)||seen.size>=30))fail('平台模型目录分页异常，请重试。',502);
    seen.add(page);
  }while(page);
  return [...models.values()].sort((a,b)=>a.id.localeCompare(b.id,'en'));
}
