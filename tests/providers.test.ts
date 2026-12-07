import {test} from 'node:test';
import assert from 'node:assert/strict';
import {listModels} from '../server/model-catalog';
import {reasoningBody} from '../server/models';
import {knownEfforts,modelWaitMs} from '../lib/model-config';

test('DeepSeek 返回账户目录、厂商报告的强度、去重与排序；只向官方域名发送密钥',async()=>{
  const result=await listModels('deepseek','sample',async(input,init)=>{
    assert.equal(String(input),'https://api.deepseek.com/models');
    assert.equal(new Headers(init?.headers).get('authorization'),'Bearer sample');
    assert.equal(init?.redirect,'manual');
    assert.equal(init?.cache,'no-store');
    return Response.json({data:[{id:'z'},{id:'a',effort:{supported_levels:['low','max']}},{id:'z'}]});
  });
  assert.deepEqual(result.map(m=>m.id),['a','z']);
  assert.deepEqual(result[0].efforts,['none','auto','low','max']);
});
test('OpenAI 目录区分推理对话模型、普通聊天模型和非对话模型',async()=>{
  const models=await listModels('openai','sample',async(url)=>{
    assert.equal(String(url),'https://api.openai.com/v1/models');
    return Response.json({data:[{id:'gpt-6.2-sol'},{id:'gpt-4o-mini'},{id:'text-embedding-3-small'},{id:'gpt-image-1'}]});
  });
  assert.equal(models.length,2);assert.deepEqual(models[0].efforts,['auto']);
  assert.ok(models[1].efforts.includes('low'));assert.ok(!models[1].efforts.includes('none'));
  assert.ok(models[1].efforts.includes('max'));
  assert.ok(knownEfforts('openai','gpt-6-luna').includes('none'));
});
test('OpenRouter 使用账户过滤端点和模型级思考能力，只显示可以输出文本的模型',async()=>{
  const models=await listModels('openrouter','sample',async(url)=>{
    assert.equal(String(url),'https://openrouter.ai/api/v1/models/user');
    return Response.json({data:[{id:'a',architecture:{output_modalities:['image']}},{id:'b',reasoning:{mandatory:true,supported_efforts:['high','none']}},{id:'c',supported_parameters:['seed']}]});
  });
  assert.deepEqual(models.map(x=>x.efforts),[['auto','high'],['auto']]);
});
test('Gemini 目录跨页合并，过滤嵌入模型，密钥不会进入 URL',async()=>{
  const calls:string[]=[];
  const models=await listModels('gemini','sample',async(url,init)=>{
    calls.push(String(url));assert.equal(new Headers(init?.headers).get('x-goog-api-key'),'sample');
    assert.ok(!String(url).includes('sample'));
    return Response.json(calls.length===1?{models:[{name:'models/gemini-4-neon',supportedGenerationMethods:['generateContent']}],nextPageToken:'p2'}:{models:[{name:'models/gemini-2.5-flash'},{name:'models/emb',supportedGenerationMethods:['embedContent']}]});
  });
  assert.equal(calls.length,2);assert.ok(calls[1].includes('pageToken=p2'));
  assert.deepEqual(models.map(m=>m.id),['gemini-2.5-flash','gemini-4-neon']);assert.ok(models[1].efforts.includes('xhigh'));
});
test('目录鉴权错误/限流/网络失败可处理，不接受调用者自定目的地址',async()=>{
  await assert.rejects(listModels('custom','sample',async()=>{throw Error('unexpected')}),/官方平台/);
  await assert.rejects(listModels('deepseek','',async()=>Response.json({})),/API Key/);
  await assert.rejects(listModels('deepseek','sample',async()=>new Response(null,{status:401})),/权限/);
  await assert.rejects(listModels('deepseek','sample',async()=>new Response(null,{status:429})),/频繁/);
  await assert.rejects(listModels('deepseek','sample',async()=>{throw Error('sample')}),/连接/);
  await assert.rejects(listModels('deepseek','sample',async()=>Response.json({error:'sample'})),/无法读取/);
});
test('各厂商请求格式区分自动/关闭/不同思考等级，推理留有相应时限',()=>{
  assert.deepEqual(reasoningBody({provider:'deepseek',effort:'high'}),{thinking:{type:'enabled'},response_format:{type:'json_object'},reasoning_effort:'high'});
  assert.deepEqual(reasoningBody({provider:'deepseek',effort:'auto'}),{thinking:{type:'enabled'},response_format:{type:'json_object'}});
  assert.equal(reasoningBody({provider:'deepseek',effort:'none'}).thinking?.type,'disabled');
  assert.deepEqual(reasoningBody({provider:'openai',effort:'medium'}),{reasoning_effort:'medium'});
  assert.deepEqual(reasoningBody({provider:'gemini',effort:'xhigh'}),{reasoning_effort:'xhigh'});
  assert.deepEqual(reasoningBody({provider:'openrouter',effort:'low'}),{reasoning:{effort:'low'}});
  assert.deepEqual(reasoningBody({provider:'openai',effort:'auto'}),{});
  assert.ok(!knownEfforts('gemini','gemini-4-neon').includes('none'));
  assert.ok(modelWaitMs('high')>modelWaitMs('low')&&modelWaitMs('low')>modelWaitMs('none'));
});
