import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { InkSheet } from './ink-sheet'
import { kingdomHeroesForEdition } from '../../game/kingdoms-catalog'
import { expansionNamesFor, rulesetName, heroesForRuleset, team3v3Heroes, type Ruleset } from '../../game/catalog'
import { HeroDetail } from './library'
import type { DraftMode } from '../../game/room-rules'
import { competitiveSizes, competitiveSummary, isCompetitive, tableModes, type TableMode } from '../../game/room-rules'
import { modeDeckSize } from './card-sources'
import { IdentityComposition } from './draft-picker'
import { CardDetail, PlayerDetail } from './player-cards'
import type { Action, ApiFields, Dialog, Room } from './types'
import { Icon } from './visuals'
import { defaultModels as defaults, defaultEffort, effortLabels, knownEfforts, type Effort, type ModelChoice } from '../../lib/model-config'
import { useShellBridge } from './shell-context'
import {inverseModel,inverseProvider} from '../../lib/inverse-model'
import './model-controls.css'

const providers: Record<string, string> = {
  [inverseProvider]: inverseModel + '（内置）',
  localrl: '本地 ONNX（旧版推理服务）',
  deepseek: 'DeepSeek',
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  gemini: 'Google Gemini',
  custom: '自定义兼容服务',
}
const confirmations: Record<string, [string, string, string]> = {
  rematch: ['再来一局', '全桌将回到准备房间，保留座位和房间设置。本局战报和聊天将清空，由房主再次开局。', '返回准备房间'],
  close: ['解散房间', '房间将关闭，所有玩家都会离开这桌。', '解散房间'],
  leave: [
    '离开房间',
    '准备阶段离开会释放你占用的席位。对局开始后可凭房号返回。',
    '离开房间',
  ],
  unseat: ['离开这个席位', '你将回到旁观席，可以重新选择座位。', '确认离座'],
  revoke: [
    '撤销模型凭据',
    '此席位将无法继续调用你的密钥。进行中的对局会暂停，等待你重新配置。',
    '撤销凭据',
  ],
}
export function Modal({
  data,
  room,
  close,
  run,
  busy,
  error,
  nickname,
}: {
  data: Dialog
  room: Room | null
  close: () => void
  run: Action
  busy: boolean
  error: string
  nickname: string
}) {
  const s = room?.seats[data.index ?? -1]
  const bridge = useShellBridge()
  const [name, setName] = useState(
    data.type === 'model' ? (s?.kind === 'model' ? s.name : '') : nickname,
  )
  const [mode,setMode]=useState<TableMode>('identity')
  const [dualCommand,setDualCommand]=useState(false)
  const [size, setSize] = useState(room?.size ?? 5)
  const [agentVision,setAgentVision]=useState<'seat'|'omniscient'>('seat')
  const [print,setPrint]=useState<'mobile'|'classic'>('mobile')
  const [ruleset, setRuleset] = useState<Ruleset>('all')
  const classicOnly=mode==='team2v2'
  const poolEdition=classicOnly?'classic':print
  const mobileTeam=mode==='team3v3'&&poolEdition==='mobile'
  const heroPool=mode==='team3v3'?team3v3Heroes:heroesForRuleset
  const [draftMode,setDraftMode] = useState<DraftMode>('random')
  const [listedPublic,setListedPublic]=useState(true)
  const [access,setAccess]=useState<'code'|'password'|'friends'>('code')
  const [roomPassword,setRoomPassword]=useState('')
  const [code, setCode] = useState(data.initial || '')
  const [provider, setProvider] = useState(s?.provider || inverseProvider)
  const [model, setModel] = useState(s?.model || defaults[s?.provider || inverseProvider])
  const [key, setKey] = useState('')
  const [endpoint, setEndpoint] = useState(s?.endpoint || (s?.provider === 'localrl' ? 'http://127.0.0.1:8788/decide' : ''))
  const [keepForRematch, setKeepForRematch] = useState(s?.keepForRematch ?? (s?.provider === 'localrl'))
  const [limit, setLimit] = useState(String(s?.limit || (s?.provider === 'localrl' ? 2000 : 160)))
  const [effort, setEffort] = useState<Effort>(s?.effort ?? defaultEffort(provider))
  const [models, setModels] = useState<ModelChoice[]>([])
  const [manual, setManual] = useState(true)
  const [loading, setLoading] = useState(false)
  const [feedback, setFeedback] = useState('')
  const lookup = useRef<AbortController | null>(null)
  const levels = models.find(m=>m.id===model)?.efforts ?? knownEfforts(provider,model)
  const selectedEffort = levels.includes(effort) ? effort : levels[0]
  function clearModels(){
    lookup.current?.abort()
    setLoading(false);setModels([]);setFeedback('');setManual(true)
  }
  async function fetchModels(){
    if(!room||!key.trim()||loading)return
    const controller=new AbortController()
    lookup.current=controller;setLoading(true);setFeedback('')
    try{
      const res=await fetch('/api/table',{method:'POST',credentials:'same-origin',cache:'no-store',
        headers:{'Content-Type':'application/json'},signal:controller.signal,
        body:JSON.stringify({op:'models',code:room.code,provider,key})})
      const body=await res.json() as {models?:ModelChoice[];error?:string}
      if(controller.signal.aborted)return
      if(!res.ok||!Array.isArray(body.models))throw new Error(body.error||'无法获取模型目录。')
      setModels(body.models)
      if(!body.models.length){setManual(true);setFeedback('这个账户没有返回可用的对话模型。');return}
      setModel(body.models.some(m=>m.id===model)?model:body.models[0].id)
      setManual(false);setFeedback('已获取 '+body.models.length+' 个模型')
    }catch(e){if(!controller.signal.aborted)setFeedback(e instanceof Error?e.message:'无法连接模型目录。')}
    finally{if(!controller.signal.aborted)setLoading(false)}
  }
  const title =
    data.type === 'create'
      ? '创建房间'
      : data.type === 'join'
        ? '加入房间'
        : data.type === 'model'
          ? '接入模型'
          : confirmations[data.op || 'leave']?.[0]
  useEffect(() => () => { lookup.current?.abort() }, [])
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    let op: string = data.type,
      fields: ApiFields = {}
    if (op === 'create') fields = { name, mode, size, edition:poolEdition, ruleset:draftMode==='free'?'all':ruleset, draftMode, agentVision, dualCommand:mode==='team3v3'&&dualCommand,
      ...(bridge?{listed:listedPublic,access,password:access==='password'?roomPassword:''}:{}) }
    else if (op === 'join') fields = { name, code: code.trim().toUpperCase() }
    else if (op === 'model') {
      op = 'seat'
      fields = provider === inverseProvider ? { index: data.index, kind: 'model', provider } : {
        index: data.index,
        kind: 'model',
        name,
        provider,
        model,
        keepForRematch,
        effort:selectedEffort,
        endpoint: provider === 'custom' || provider === 'localrl' ? endpoint : undefined,
        key: provider === 'localrl' ? 'local-rl' : key,
        limit: Number(limit),
      }
    } else if (op === 'confirm') {
      op = data.op || 'leave'
      fields = { index: data.index }
      if (op === 'unseat') {
        op = 'seat'
        fields.kind = 'empty'
      }
    }
    if (await run(op, fields)) {
      setKey('')
      close()
    }
  }
  return (
    <InkSheet title={title || ({player:'角色详情',card:'卡牌详情',hero:'武将详情'} as Record<string,string>)[data.type] || '房间'}
      className={'ink-dialog ' + (data.type === 'hero' ? 'portrait-dialog' : data.type === 'player' ? 'player-dialog' : '')}
      close={close} locked={busy}>
      <div className="dialog-body">
        <button
          type="button"
          className="dialog-x icon-btn"
          onClick={close}
          disabled={busy}
          aria-label="关闭"
        >
          <Icon name="close" size={20} />
        </button>
        {data.type === 'player' ? (
          <PlayerDetail room={room} seat={data.index ?? -1} />
        ) : data.type === 'card' ? (
          <CardDetail room={room} cardId={data.index ?? -1} catalogName={data.initial}
            busy={busy} error={error} run={run} close={close} />
        ) : data.type === 'hero' ? (
          <HeroDetail edition={data.edition??room?.edition} index={data.index ?? 0} kingdomName={data.kingdomName} godZhaoyunEdition={room?.game?.godZhaoyunEdition} />
        ) : (
          <form onSubmit={submit}>
            <div className="eyebrow">
              <span />
              {data.type === 'model'
                ? '模型席位'
                : data.type === 'confirm'
                  ? '房间操作'
                  : data.type==='create' ? '新牌桌' : '房间'}
            </div>
            <h2 id="dialog-title">{title}</h2>
            {(data.type === 'join' || data.type === 'create') && (
              <label className="field">
                你的昵称
                <input
                  data-initial-focus
                  required
                  maxLength={24}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="nickname"
                  placeholder="输入牌桌昵称"
                />
              </label>
            )}
            {data.type === 'join' && (
              <label className="field">
                房间号
                <input
                  className="code-entry"
                  required
                  minLength={6}
                  maxLength={6}
                  pattern="[A-Z2-9]{6}"
                  value={code}
                  onChange={(e) =>
                    setCode(
                      e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''),
                    )
                  }
                  placeholder="六位房号"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
            )}
            {data.type === 'create' && <label className="field">对战玩法
              <select aria-label="对战玩法" value={mode} onChange={e=>{
                const next=e.target.value as TableMode
                setMode(next)
                if(next==='military8')setSize(8)
                else if(next!=='kingdoms'&&size<5)setSize(5)
                if(isCompetitive(next)){if(next==='team3v3'||ruleset==='fame2015'||ruleset==='fame2013'||ruleset==='fame2014'||ruleset==='fame2016'||ruleset==='fame2017'||ruleset==='mou'||ruleset==='shi')setRuleset('all');setSize(competitiveSizes[next]);setDraftMode('random')}
                if(next==='kingdoms'){if(size<4)setSize(4);setDraftMode('random');setAgentVision('seat')}
              }}>{Object.entries(tableModes).map(([id,label])=><option key={id} value={id}>{label} · {modeDeckSize(id as TableMode)} 张</option>)}</select>
              <small>{isCompetitive(mode)?competitiveSummary[mode]:mode==='kingdoms'?'四势力独立牌堆，'+kingdomHeroesForEdition(print).length+' 将、108 张牌。每席私选同势力双将。':mode==='standard'?'5–8 人，使用标准版与 EX 的 108 张游戏牌。':(mode==='military8'?'固定 8 人':'5–8 人')+'，标准含 EX 的 108 张加军争篇 52 张，共 160 张。'}</small>
            </label>}
            {data.type==='create'&&!classicOnly&&<label className="field">武将版本
              <select aria-label="武将版本" value={print} onChange={e=>{
                setPrint(e.target.value as 'classic'|'mobile')
                if(mode==='team3v3'||ruleset==='fame2015'||ruleset==='fame2013'||ruleset==='fame2014'||ruleset==='fame2016'||ruleset==='fame2017'||ruleset==='mou'||ruleset==='shi')setRuleset('all')
              }}>
                <option value="mobile">移动版</option><option value="classic">经典版</option>
              </select>
            </label>}
            {data.type==='create'&&mode==='duel1v1'&&print==='mobile'&&<small>单挑专属武将有何进、牛金、韩遂。轮选十将，私下安排首发和两名替补。</small>}
            {data.type === 'create' && mode!=='kingdoms' && !isCompetitive(mode) && (
              <label className="field">选将方式
                <select aria-label="选将方式" value={draftMode} onChange={e=>setDraftMode(e.target.value as DraftMode)}>
                  <option value="random">标准抽选</option><option value="free">全武将自由选将</option>
                </select>
                <small>{draftMode==='free'
                  ? '开放当前全部 '+heroesForRuleset('all',poolEdition).length+' 将。主公先选，之后按座次锁定并公开，每将限一席。'
                  : '从下方武将包抽取候选。主公先选，其余角色各从三名候选中选一位。'}</small>
              </label>
            )}
            {data.type==='create'&&mode==='team3v3'&&<label className="field">操控席位<select value={dualCommand?'dual':'six'} onChange={e=>setDualCommand(e.target.value==='dual')}><option value="six">六人协同，每人一席</option><option value="dual">双人统率，每人三席</option></select></label>}
            {data.type === 'create' && mode!=='kingdoms' && mode!=='duel1v1' && draftMode==='random' && (
              <fieldset className="edition-select">
                <legend>武将范围</legend>
                {(['standard', 'expansion'] as const).map((edition) => (
                  <label key={edition}>
                    <input type="radio" name="ruleset" value={edition}
                      checked={edition==='standard'?ruleset==='standard':ruleset!=='standard'} onChange={() => setRuleset(edition)} />
                    <span><b>{edition === 'expansion' ? '扩展武将' : '标准版'}</b>
                      <small>{edition === 'expansion' ? '神话再临、一将成名、界一将、界限突破与 SP' : '经典标准 25 将'}</small>
                    </span>
                  </label>
                ))}
                {ruleset!=='standard' && <label className="pack-choice">武将池
                  <select aria-label="扩展武将池" value={ruleset} onChange={e=>setRuleset(e.target.value as Ruleset)}>
                    <option value="all">{mobileTeam?'全部武将（含国战明将）':'全部已开放身份武将'}</option><option value="expansion">标准＋神话再临六包</option>
                    {Object.keys(expansionNamesFor(poolEdition)).filter(k=>heroesForRuleset(k as Ruleset,poolEdition).length>25).map(k=><option key={k} value={k}>{'标准＋'+(k==='fame2015'&&poolEdition==='mobile'?'一将成名2015':rulesetName(k as Ruleset))}</option>)}
                  </select><small>{heroPool(ruleset,poolEdition).length} 将{mobileTeam&&ruleset==='all'?' · 含国战关羽、国战黄月英、国战许褚，单将明置':''}</small></label>}
              </fieldset>
            )}
            {data.type === 'create' && (
              <label className="field">模型记忆视角
                <select aria-label="模型记忆视角" value={agentVision} onChange={e=>setAgentVision(e.target.value as 'seat'|'omniscient')}>
                  <option value="seat">整局公开记录＋本席私有信息</option>
                  {mode!=='kingdoms'&&<option value="omniscient">纯人机全知：所有席位身份、手牌和记录</option>}
                </select><small>有真人参赛时模型按各自席位获取整局记录。</small>
              </label>
            )}
            {data.type === 'create' && (
              <fieldset className="size-select">
                <legend>参战人数</legend>
                {(isCompetitive(mode)?[competitiveSizes[mode]]:mode==='military8'?[8]:mode==='kingdoms'?[4,5,6,7,8]:[5,6,7,8]).map((i) => (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={i === size}
                    className={i === size ? 'selected' : ''}
                    onClick={() => setSize(i)}
                  >
                    {i} 人
                  </button>
                ))}
              </fieldset>
            )}
            {data.type==='create'&&mode!=='kingdoms'&&!isCompetitive(mode)&&<IdentityComposition size={size}/>}
            {data.type==='create'&&bridge&&(
              <fieldset className="edition-select">
                <legend>联机酒馆</legend>
                <label className="check">
                  <input type="checkbox" checked={listedPublic} onChange={e=>setListedPublic(e.target.checked)}/>
                  公开到酒馆（实时显示空席）
                </label>
                <label className="field">加入方式
                  <select aria-label="房间加入方式" value={access} onChange={e=>setAccess(e.target.value as 'code'|'password'|'friends')}>
                    <option value="code">凭房号加入</option>
                    <option value="password">密码房</option>
                    {bridge.authUser&&<option value="friends">仅限好友</option>}
                  </select>
                  <small>{!listedPublic?'不公开时，只有拿到房号或邀请链接的人能找到这桌。':access==='friends'?'会显示在酒馆，但只有房主的好友可以入座。':'会实时显示在酒馆，其他玩家可凭空席落座。'}</small>
                </label>
                {access==='password'&&(
                  <label className="field">房间密码
                    <input type="password" autoComplete="new-password" required minLength={4} maxLength={128}
                      value={roomPassword} onChange={e=>setRoomPassword(e.target.value)} placeholder="至少 4 个字符"/>
                    <small>加入该房时需要输入此密码。</small>
                  </label>
                )}
                {access==='friends'&&!bridge.authUser&&<p role="alert">好友房需要先登录账号。</p>}
              </fieldset>
            )}
            {data.type === 'model' && (
              <>
                <label className="field">
                  模型平台
                  <select
                    value={provider}
                    onChange={(e) => {
                      const next = e.target.value
                      setProvider(next)
                      clearModels()
                      setEffort(defaultEffort(next))
                      setModel(defaults[next])
                      setKey('')
                      setEndpoint(next === 'localrl' ? 'http://127.0.0.1:8788/decide' : '')
                      setLimit(String(Math.max((s?.calls ?? 0)+1,next==='localrl'?2000:160)))
                      setKeepForRematch(next==='localrl')
                    }}
                  >
                    {Object.entries(providers).filter(([value])=>value!==inverseProvider||s?.kind==='empty').map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {provider === inverseProvider ? (
                  <p className="form-hint">免 API Key，每席独立判断，只读取自己的视角，不参与桌聊。续局时重新开始记忆。</p>
                ) : <>
                {provider === 'localrl' && (
                  <label className="field">
                    本地推理地址
                    <input
                      required
                      type="url"
                      placeholder="http://127.0.0.1:8788/decide"
                      value={endpoint}
                      onChange={(e) => setEndpoint(e.target.value)}
                    />
                    <small>免 API Key、毫秒级本地出牌。使用前请先启动 ink-sanguosha-ai 推理服务。</small>
                  </label>
                )}
                {provider === 'custom' && (
                  <label className="field">
                    API 地址
                    <input
                      required
                      type="url"
                      placeholder="https://example.com/v1"
                      value={endpoint}
                      onChange={(e) => setEndpoint(e.target.value)}
                    />
                  </label>
                )}
                {provider !== 'localrl' && (
                  <label className="field">API Key
                    <input type="password" required autoComplete="off" value={key} maxLength={4096}
                      onChange={e=>{setKey(e.target.value);clearModels()}} placeholder="输入此平台的 API Key"/>
                  </label>
                )}
                {provider!=='custom' && provider!=='localrl' && <div className="model-lookup">
                  <button type="button" disabled={!key.trim()||loading} onClick={fetchModels}>{loading?'获取中…':'获取可用模型'}</button>
                  {models.length>0 && <button type="button" onClick={()=>{if(manual&&!models.some(m=>m.id===model))setModel(models[0].id);setManual(!manual)}}>{manual?'从列表选择':'手动输入 ID'}</button>}
                  <span role="status">{feedback}</span>
                </div>}
                <div className="dual-fields">
                  <label className="field">
                    模型 ID
                    {!manual&&models.length>0 ? <select aria-label="模型 ID" value={model} onChange={e=>setModel(e.target.value)}>
                      {models.map(m=><option value={m.id} key={m.id}>{m.name===m.id?m.id:m.name+' · '+m.id}</option>)}
                    </select> : <input
                      required
                      value={model}
                      maxLength={150}
                      onChange={(e) => setModel(e.target.value)}
                      spellCheck={false}
                    />}
                  </label>
                  <label className="field">
                    该席调用上限
                    <input
                      required
                      type="number"
                      min={(s?.calls ?? 0) + 1}
                      max={10000}
                      value={limit}
                      onChange={(e) => setLimit(e.target.value)}
                    />
                  </label>
                </div>
                {provider !== 'localrl' && (
                  <label className="field">思考强度
                    <select aria-label="思考强度" value={selectedEffort} disabled={levels.length<2} onChange={e=>setEffort(e.target.value as Effort)}>
                      {levels.map(level=><option key={level} value={level}>{effortLabels[level]}</option>)}
                    </select>
                    {levels.length<2&&<small>此模型使用平台默认设置。</small>}
                  </label>
                )}
                <label className="field">
                  席位名称 <small>可选</small>
                  <input
                    maxLength={24}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={room?.phase === 'playing'}
                    placeholder={provider === 'localrl' ? '墨阵AI' : (model || '模型昵称')}
                  />
                </label>
                <label className="rematch-consent">
                  <input type="checkbox" checked={keepForRematch} onChange={e=>setKeepForRematch(e.target.checked)} />
                  {provider === 'localrl' ? '续局时保留此自研 AI 席位' : '同意此席在本房续局时沿用 API Key'}
                </label>
                {provider === 'localrl' ? (
                  <p className="form-hint">
                    此席使用单独运行的 ONNX 推理服务，可用模式取决于服务配置。
                  </p>
                ) : (
                  <>
                    <p className="form-hint">默认每局结束清除密钥。勾选后，密钥保留到撤销席位或房间关闭。续局沿用该席剩余的调用次数。</p>
                    <p className="form-hint">
                      出牌请求包含该席可见的身份、手牌和合法动作。桌聊回复单独请求，只提供公开信息。两者都计入调用上限，由你的 API 账户计费。
                    </p>
                  </>
                )}
                </>}
              </>
            )}
            {data.type === 'confirm' && (
              <p className="confirm-message">
                {confirmations[data.op || 'leave'][1]}
              </p>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="btn primary submit-btn"
              disabled={busy}
            >
              <Icon
                name={
                  data.type === 'create'
                    ? 'plus'
                    : data.type === 'model'
                      ? 'chip'
                      : data.type === 'join'
                        ? 'enter'
                        : 'check'
                }
                size={17}
              />
              {busy
                ? '处理中…'
                : data.type === 'confirm'
                  ? confirmations[data.op || 'leave'][2]
                  : title}
            </button>
          </form>
        )}
      </div>
    </InkSheet>
  )
}
