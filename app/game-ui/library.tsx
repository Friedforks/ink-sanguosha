import { useState } from 'react'
import { RelatedSkills } from './skill-references'
import {godZhaoyunSources,heroInEdition,type GodZhaoyunEdition} from '../../game/god-zhaoyun-version'
import { duelHeroes } from '../../game/ranked-pool'
import { duelOnly } from '../../game/expansions/frontier/duel-roster'
import { cardMeta, heroes, playableMobileHeroes, mobileDuelHeroes, heroesForRuleset, expansionNamesFor, rulesetName, type Ruleset } from '../../game/catalog'
import { kingdomHeroesForEdition, type KingdomHero } from '../../game/kingdoms-catalog'
import { mobileIdentityRoster } from '../../game/expansions/identity-mobile.roster'
import { Heading, Icon, Portrait } from './visuals'
import CardArt from './card-art'
import { cardOrigins,matchesCard,modeDeckSize } from './card-sources'
import './card-gallery.css'
import type { Dialog } from './types'

type Open = (value: Dialog) => void
const packSources = {
  mou:'https://www.sanguosha.cn/pc/hero-detail-571.html',
  shi:'https://www.sanguosha.cn/pc/hero-detail-643.html',
  fame2017:'https://www.sanguosha.com/news/20170628_4808_0618',
  fame2016:'https://www.sanguosha.com/news/20161221_7708_5617',
  fame2014:'https://www.sanguosha.com/news/20140304_7596_4122',
  fame2013:'https://www.sanguosha.com/news/20161102_6337_2211',
  fame2011:'https://www.sanguosha.com/news/20150423_2773_1118',
  fame2011Jie:'https://www.sanguosha.cn/pc/hero-list.html',
  fame2015:'https://www.sanguosha.cn/news-detail-185.html',
  fame2012:'https://www.sanguosha.com/news/20150723_5319_3515',
  breakthrough:'https://www.sanguosha.cn/hero-list.html',
  sp:'https://www.sanguosha.cn/hero-list.html',
  wind:'https://ks3-cn-beijing.ksyun.com/attachment/74ad98665ac744c138ba8c988d85d149#page=10',
  fire:'https://ks3-cn-beijing.ksyun.com/attachment/74ad98665ac744c138ba8c988d85d149#page=14',
  forest:'https://ks3-cn-beijing.ksyun.com/attachment/74ad98665ac744c138ba8c988d85d149#page=16',
  mountain:'https://www.sohu.com/a/304729533_120099886',
  shadow:'https://www.gaoshouyou.com/sgs/xinwen/104759',
  thunder:'https://www.sohu.com/a/304729661_120099891',
}
const featured = ['曹操', '关羽', '周瑜', '吕布', '貂蝉']
const titles: Record<string, string> = {
  曹操: '魏武帝',
  关羽: '美髯公',
  周瑜: '大都督',
  吕布: '武之化身',
  貂蝉: '绝世的舞姬',
}
const factionName: Record<string, string> = {
  魏: '魏国',
  蜀: '蜀汉',
  吴: '东吴',
  群: '群雄',
  神: '神将',
}
export function Camp({ faction }: { faction: string }) {
  return <span className={'camp camp-' + faction}>{faction}</span>
}
function GeneralCard({
  hero,
  open,
  kingdoms = false,
}: {
  hero: (typeof heroes)[number] | KingdomHero
  open: Open
  kingdoms?: boolean
}) {
  return (
    <button
      className="general-card"
      onClick={() => open({ type: 'hero', edition:hero.edition??'classic', index: hero.portrait, kingdomName: kingdoms ? hero.name : undefined })}
      aria-label={'查看' + (kingdoms ? '国战' : '') + hero.name + '的技能'}
    >
      <Portrait index={hero.portrait} />
      <span className="general-shade" />
      <span className="hero-corner" />
      <span className="general-camp">
        <Camp faction={hero.faction} />
      </span>
      <span className="general-caption">
        <span className="general-name">{hero.name}</span>
        <span className="general-title">
          {hero.heroId?.startsWith('ink:identity:')?'墨阵原创 · ':''}{kingdoms ? hero.hp + ' 阴阳鱼 · ' + hero.skills.map(s=>s.name).join(' · ') : titles[hero.name] || hero.skills.map((s) => s.name).join(' · ')}
        </span>
      </span>
    </button>
  )
}
export function Home({
  interactive,
  open,
  showHeroes,
  previewEffects, openReplay,
  activeRoom,
  backRoom,
}: {
  interactive: boolean
  open: Open
  showHeroes: () => void
  openReplay: () => void
  previewEffects: () => void
  activeRoom?: string
  backRoom: () => void
}) {
  return (
    <div className="home-page page-in">
      <section className="campaign">
        <div className="campaign-image" />
        <div className="campaign-paper" />
        <div className="campaign-content">
          <div className="campaign-label">
            <span className="label-mark">戰</span>
            <span>身份 · 军八 · 国战</span>
          </div>
          <h1>对战大厅</h1>
          <p>{activeRoom ? '当前房间 · '+activeRoom : '与好友或 AI 入席，同桌对弈。'}</p>
          <div className="campaign-actions">
            {interactive && document.documentElement.dataset.host==='go' && <a href={'?platform=1'} className="btn paper">联机大厅</a>}
            <button
              className="btn primary"
              disabled={!interactive}
              onClick={() =>
                activeRoom ? backRoom() : open({ type: 'create' })
              }
            >
              <Icon name={activeRoom ? 'enter' : 'plus'} />
              {activeRoom ? '返回牌桌' : '创建房间'}
            </button>
            <button
              className="btn paper"
              disabled={!interactive}
              onClick={() => open({ type: 'join' })}
            >
              <Icon name="enter" />
              加入房间
            </button>
            <button className="btn" type="button" disabled={!interactive} aria-haspopup="dialog" onClick={openReplay}><Icon name="scroll" size={17}/> 对局回放</button>
            <button className="btn preview-effects" type="button" disabled={!interactive}
              aria-haspopup="dialog" onClick={previewEffects}>
              <Icon name="play" size={17}/> 试看特效
            </button>
          </div>
        </div>

      </section>
      <div className="home-stat">
        <span>
          <Icon name="users" />
          <strong>4–8</strong> 人对局
        </span>
        <i />
        <span>
          <Icon name="fan" />
          <strong>{playableMobileHeroes.length}</strong> 位身份武将
        </span>
        <i />
        <span>
          <Icon name="cards" />
          <strong>{modeDeckSize('identity')}</strong> 张经典身份牌
        </span>
      </div>
      <section className="featured">
        <Heading
          eyebrow="标准武将"
          title="名将列传"
          right={
            <button className="text-action" onClick={showHeroes}>
              全部武将 <Icon name="chev" size={15} />
            </button>
          }
        />
        <div className="feature-grid">
          {featured.map((name) => {
            const hero = heroes.find((h) => h.name === name)!
            return <GeneralCard key={name} hero={hero} open={open} />
          })}
        </div>
      </section>
    </div>
  )
}
export function Library({ open }: { open: Open }) {
  const [faction, setFaction] = useState('全势力')
  const [pack, setPack] = useState<Ruleset | 'kingdoms' | 'duel1v1'>('all')
  const [query, setQuery] = useState('')
  const [edition,setEdition]=useState<'mobile'|'classic'>('mobile')
  const kingdoms = pack === 'kingdoms'
  const pool = pack==='duel1v1'?duelHeroes(edition):kingdoms ? kingdomHeroesForEdition(edition) : heroesForRuleset('all',edition).filter(h => pack === 'all' || h.pack === pack)
  const matches = pool.filter(
    (h) =>
      (faction === '全势力' || faction === h.faction) &&
      (h.name + (h.officialId===253?'蒯越蒯良':'') + h.skills.map((s) => s.name+s.description).join('')).includes(query.trim()),
  )
  return (
    <div className="library-page page-in">
      <div className="page-title">
        <div className="eyebrow">
          <span />
          武将与技能
        </div>
        <h1>武将图鉴</h1>
      </div>
      <div className="library-tools">
        <label className="pack-filter">
          <select aria-label="图鉴规则版本" value={edition} onChange={e=>{
            setEdition(e.target.value as 'classic'|'mobile')
            if(pack==='fame2015'||pack==='fame2013'||pack==='fame2014'||pack==='fame2016'||pack==='fame2017'||pack==='mou'||pack==='shi')setPack('all')
          }}>
            <option value="mobile">移动版</option><option value="classic">经典版</option>
          </select>
        </label>
        <label className="pack-filter">
          <select aria-label="筛选武将版本" value={pack} onChange={e => {
            const selected=e.target.value as Ruleset | 'kingdoms' | 'duel1v1'
            setPack(selected)
            if((selected==='kingdoms'||selected==='duel1v1') && faction==='神')setFaction('全势力')
          }}>
            <option value="all">全部身份武将</option>
            <option value="kingdoms">国战 · 四势力双将</option>
            <option value="duel1v1">单挑擂台</option>
            <option value="standard">标准版</option>
            {Object.entries(expansionNamesFor(edition)).map(([key,label]) => <option key={key} value={key}>{key==='fame2015'?label:rulesetName(key as Ruleset)}</option>)}
          </select>
        </label>
        <div className="filters">
          {(kingdoms||pack==='duel1v1' ? ['全势力','魏','蜀','吴','群'] : ['全势力', '魏', '蜀', '吴', '群', '神', '魔']).map((f) => (
            <button
              key={f}
              aria-pressed={f === faction}
              className={f === faction ? 'selected' : ''}
              onClick={() => setFaction(f)}
            >
              {factionName[f] || f}
            </button>
          ))}
        </div>
        <label className="search-input">
          <Icon name="search" size={17} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索武将或技能"
            aria-label="搜索武将或技能"
          />
        </label>
      </div>
      <div className="feature-grid catalogue">
        {matches.map((hero) => (
          <GeneralCard key={hero.heroId??hero.name} hero={hero} open={open} kingdoms={kingdoms} />
        ))}
      </div>
      {!matches.length && (
        <p className="empty-message">未找到符合条件的武将。</p>
      )}
    </div>
  )
}
export function HeroDetail({ index, edition, kingdomName, godZhaoyunEdition='mobile' }: { index: number; edition?:'classic'|'mobile'; kingdomName?:string; godZhaoyunEdition?:GodZhaoyunEdition }) {
  const identity = !kingdomName && (heroesForRuleset('all',edition).find(hero=>hero.portrait===index)??(edition==='mobile'&&mobileDuelHeroes.find(hero=>hero.portrait===index)))
  const h = kingdomName ? kingdomHeroesForEdition(edition).find(hero=>hero.name===kingdomName) : identity && heroInEdition(identity,godZhaoyunEdition)
  if(!h)return null
  const identityPack = 'pack' in h ? h.pack : undefined
  const mobile = identityPack ? mobileIdentityRoster.find(row=>row.entry[1]===h.name) : undefined
  const dragon=h.name==='神赵云'
  const original=h.heroId?.startsWith('ink:identity:')
  const source = original?undefined:h.officialId?'https://www.sanguosha.cn/hero-info.html?id='+h.officialId:dragon ? godZhaoyunSources[godZhaoyunEdition] : kingdomName ? 'https://guozhan.sanguosha.com/prince_brand/' : mobile ? 'https://www.sanguosha.cn/index.php/pc/hero-detail-'+mobile.id+'.html' : identityPack && identityPack!=='standard' ? packSources[identityPack] : undefined
  return (
    <div className="hero-detail">
      <div className="hero-art">
        <Portrait index={h.portrait} />
      </div>
      <div className="hero-bio">
        <div className="hero-details-label">
          <Camp faction={h.faction} />
          {factionName[h.faction]}
          <span>·</span>
          {original?'墨阵原创':edition==='mobile'?'移动版':'经典版'} · {h.hp} {kingdomName?'阴阳鱼':'点体力'} <span>·</span> {duelOnly(h.officialId)?'单挑擂台专属':identityPack ? '身份 · '+(identityPack==='fame2015'&&edition==='mobile'?'一将成名2015':rulesetName(identityPack)) : '国战'}
        </div>
        <h2 id="dialog-title">{h.name}</h2>
        {source && <a className="rules-source" href={source} target="_blank" rel="noreferrer">{h.officialId?'官方图鉴 · '+h.officialId:dragon?(godZhaoyunEdition==='mobile'?'移动版身份场武将图鉴':'原山包技能 · OL 2.83 说明'):kingdomName?'游卡国战武将图鉴':mobile?'移动版身份场武将图鉴':'查阅此包规则出处'} ↗</a>}
        {h.skills.map((s) => (
          <div className="skill" key={s.name}>
            <h3>{s.name}</h3>
            <p>{s.description}</p>
            <RelatedSkills name={s.name} context={{heroName:h.name,kingdoms:!!kingdomName,edition:godZhaoyunEdition}}/>
          </div>
        ))}
      </div>
    </div>
  )
}
const guide = [
  {
    icon: 'hall',
    title: '从建房到开战',
    text: '经典身份供 5–8 人使用标准含 EX 与军争篇的 160 张牌。纯标准身份使用 108 张标准含 EX 游戏牌。八人军争固定八席，经典国战使用独立四势力牌堆。身份场可另外选择武将包或自由选将。玩家可旁观、亲自落座或带模型入席，坐满后由房主开战。',
  },
  {
    icon: 'flag',
    title: '身份与胜负',
    text: '主公开局亮明身份，其他人阵亡时亮身份。反贼和内奸都阵亡，主公与忠臣获胜。主公阵亡时，如果只剩内奸一人存活，内奸获胜，否则反贼获胜。打满 120 轮仍未分胜负则和局。',
  },
  {
    icon:'flag',title:'国战 · 四势力双将',
    text:'4–8 人，每人私看四名候选，依次锁定同势力的主将和副将。两将均暗置开局，准备阶段或发动技能时可明置。先明置的一方决定势力，超过开局总人数一半时，后来明置者成为各自独立的野心家。场上已确定势力且只剩同一方存活时，该方获胜。',
  },
  {
    icon:'cards',title:'八人军争 · 160 张',
    text:'主公一人、忠臣两人、反贼四人、内奸一人。108 张标准含 EX 游戏牌加入军争篇 52 张。火杀与雷杀共用出杀次数，酒可加强下一张杀，铁索让属性伤害传导给其他横置角色。',
  },
  {
    icon: 'cards',
    title: '回合与手牌',
    text: '每回合依次经过准备、判定、摸牌、出牌、弃牌和结束阶段。通常摸两张牌，出牌阶段限使用一张杀。点可用的牌直接使用，杀等牌点目标后结算。弃牌时点选多余的手牌，再点可撤选，选满即一起弃置。仁德、制衡等可自定张数的技能，选好后点击相应的交付或弃置按钮。',
  },
  {
    icon: 'bolt',
    title: '响应与救援',
    text: '成为杀的目标时可出闪。有人濒死时按顺序求桃。响应区列出当前能用的牌和技能。真人自由选将有 120 秒，其他决定有 45 秒，刷新后继续原倒计时。超时会优先放弃响应或结束出牌，必须选将或弃牌时由牌桌代选合法项。',
  },
  {
    icon: 'users',
    title: '观战与重连',
    text: '有真人参战时，旁观席显示公开牌面。真人阵亡后可在手牌区点「申请观战」，对方同意后就能跟看该席手牌。模型席由带它入房的玩家审批，双方都可结束观战。纯模型身份桌可以看全桌明牌，也可以跟随一个座位。无人观看后停止发起新的模型请求，回房可继续。用原浏览器重新打开邀请链接可以找回座位。房间连续 24 小时无状态更新后过期。',
  },
] as const
const modelGuide = [
  {
    icon: 'chip',
    title: '用自己的模型上桌',
    text: '在空位选「接入模型」。DeepSeek、OpenAI、OpenRouter 和 Google Gemini 都有预设，填入该平台的 API Key 就能使用预填模型。点「获取可用模型」可从平台返回的对话模型里选，也可以手动输入模型 ID。接入后可用「填充其余空席」沿用配置，各席单独计数，昵称末尾的数字自动递增。',
  },
  {
    icon: 'hall',
    title: '接入自建或中转服务',
    text: '选择「自定义兼容服务」，填写公网 HTTPS 接口地址、模型 ID 和 API Key。接口需支持 OpenAI 风格的 Chat Completions。服务运营者能看到这个座位的身份、手牌、公开战报及合法选项。',
  },
  {
    icon: 'bolt',
    title: '思考强度与超时',
    text: '可选强度因模型而异。DeepSeek 初始关闭思考，其他平台初始使用模型默认。通常每次等待 27 秒，极低或低为 45 秒，中为 65 秒，高为 90 秒，很高或最高为 150 秒。DeepSeek 选择「模型默认」时等待 90 秒。超时后执行合法默认动作。',
  },
  {
    icon: 'cards',
    title: '调用次数与暂停',
    text: '各模型席位默认有 160 次调用。出牌、出牌纠正和单独的桌聊回复均计次。桌聊只使用公开信息，聊天失败会显示在聊天栏。出牌因额度或权限受阻时，提供者可更新配置并恢复牌局。',
  },
] as const
export function Rulebook({open}: {open: Open}) {
  const [tab, setTab] = useState('卡牌')
  const [query,setQuery] = useState('')
  const [source,setSource] = useState('')
  const skillsOnly=tab==='技能衍生牌'||source==='技能衍生'
  const matches=cardOrigins.filter(card=>
    (!skillsOnly||card.skills.length>0) &&
    (tab==='技能衍生牌'||!source||skillsOnly||card.physical.some(row=>
      source==='identity' ? row.label==='标准含 EX'||row.label==='军争篇' : row.label===source)) &&
    matchesCard(card,query)
  )
  return (
    <div className="rules-page page-in">
      <div className="page-title">
        <div className="eyebrow">
          <span />
          牌桌指南
        </div>
        <h1>规则手册</h1>
      </div>
      <div className="filters rule-tabs">
        {['玩法', '卡牌', '技能衍生牌', '模型'].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={tab === t ? 'selected' : ''}
          >
            {t}
          </button>
        ))}
      </div>
      {tab !== '卡牌' && tab !== '技能衍生牌' ? (
        <div className="rule-list">
          {(tab === '模型' ? modelGuide : guide).map((g, i) => (
            <details key={g.title} open={i === 0}>
              <summary>
                <Icon name={g.icon} />
                <span>{g.title}</span>
                <Icon name="down" size={16} />
              </summary>
              <p>{g.text}</p>
            </details>
          ))}
        </div>
      ) : (
        <>
        <div className="library-tools card-catalogue-tools">
          <label className="search-input"><Icon name="search" size={17}/><input aria-label="搜索卡牌或转化技能" placeholder="搜索卡牌、武将或技能" value={query} onChange={e=>setQuery(e.target.value)}/></label>
          {tab==='卡牌'&&<label className="pack-filter"><select aria-label="筛选卡牌来源" value={source} onChange={e=>setSource(e.target.value)}>
            <option value="">全部来源</option>
            <option value="identity">经典身份（含军争）</option>
            {['标准含 EX','军争篇','国战基础','技能衍生'].map(label=><option key={label}>{label}</option>)}
          </select></label>}
        </div>
        {skillsOnly&&<p className="card-catalogue-note">点开牌面查看转化或视为使用的技能示例，包括发动时机与材料。实体牌来源另列于详情中。</p>}
        <div className="illustrated-deck">
          {matches.map(({name,physical,skills}) => (
            <button key={name} type="button" className="gallery-card"
              aria-label={'查看'+name+'的牌面与效果'} onClick={()=>open({type:'card',initial:name})}>
              <CardArt name={name} sizes="(max-width: 550px) 43vw, 170px" />
              <span className="gallery-caption"><small>{cardMeta[name].type} · {skillsOnly||!physical.length?skills[0]?.skill:physical.map(s=>s.label).join(' / ')}</small><strong>{name}</strong></span>
            </button>
          ))}
        </div>
        {!matches.length&&<p className="empty-message">没有符合条件的牌。</p>}
        </>
      )}
    </div>
  )
}
