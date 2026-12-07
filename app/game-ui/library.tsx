import { useState } from 'react'
import { cardMeta, deck, heroes, expansionNames, rulesetName, type Ruleset } from '../../game/catalog'
import { Heading, Icon, Portrait } from './visuals'
import CardArt from './card-art'
import { militaryRules } from '../../game/derived-card-rules'
import './card-gallery.css'
import type { Dialog } from './types'

type Open = (value: Dialog) => void
const packSources = {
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
}: {
  hero: (typeof heroes)[number]
  open: Open
}) {
  return (
    <button
      className="general-card"
      onClick={() => open({ type: 'hero', index: hero.portrait })}
      aria-label={'查看' + hero.name + '的技能'}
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
          {titles[hero.name] || hero.skills.map((s) => s.name).join(' · ')}
        </span>
      </span>
    </button>
  )
}
export function Home({
  open,
  showHeroes,
  activeRoom,
  backRoom,
}: {
  open: Open
  showHeroes: () => void
  activeRoom?: string
  backRoom: () => void
}) {
  return (
    <div className="home-page page-in">
      <div className="page-title">
        <div className="eyebrow">
          <span />
          多人对战
        </div>
        <h1>对战大厅</h1>
      </div>
      <section className="campaign">
        <div className="campaign-image" />
        <div className="campaign-paper" />
        <div className="campaign-content">
          <div className="campaign-label">
            <span className="label-mark">戰</span>
            <span>经典身份场</span>
          </div>
          <h2>群雄逐鹿</h2>
          <p>
            邀三五知己入席，或与 AI 同桌。
            <br />
            一手牌，赴一场三国之局。
          </p>
          <div className="campaign-actions">
            <button
              className="btn primary"
              onClick={() =>
                activeRoom ? backRoom() : open({ type: 'create' })
              }
            >
              <Icon name={activeRoom ? 'enter' : 'plus'} />
              {activeRoom ? '返回牌桌' : '创建房间'}
            </button>
            <button
              className="btn paper"
              onClick={() => open({ type: 'join' })}
            >
              <Icon name="enter" />
              加入房间
            </button>
          </div>
        </div>
        <span className="campaign-caption">赤壁 · 江上</span>
      </section>
      <div className="home-stat">
        <span>
          <Icon name="users" />
          <strong>5–8</strong> 人对局
        </span>
        <i />
        <span>
          <Icon name="fan" />
          <strong>{heroes.length}</strong> 位武将
        </span>
        <i />
        <span>
          <Icon name="cards" />
          <strong>{deck.length}</strong> 张游戏牌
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
  const [pack, setPack] = useState<Ruleset | 'all'>('all')
  const [query, setQuery] = useState('')
  const matches = heroes.filter(
    (h) =>
      (pack === 'all' || h.pack === pack) &&
      (faction === '全势力' || faction === h.faction) &&
      (h.name + h.skills.map((s) => s.name).join('')).includes(query.trim()),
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
          <select aria-label="筛选武将版本" value={pack} onChange={e => setPack(e.target.value as Ruleset | 'all')}>
            <option value="all">全部武将包</option>
            <option value="standard">标准版</option>
            {Object.keys(expansionNames).map(key => <option key={key} value={key}>{rulesetName(key as Ruleset)}</option>)}
          </select>
        </label>
        <div className="filters">
          {['全势力', '魏', '蜀', '吴', '群', '神'].map((f) => (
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
          <GeneralCard key={hero.name} hero={hero} open={open} />
        ))}
      </div>
      {!matches.length && (
        <p className="empty-message">未找到符合条件的武将。</p>
      )}
    </div>
  )
}
export function HeroDetail({ index }: { index: number }) {
  const h = heroes.find((hero) => hero.portrait === index) || heroes[0]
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
          {h.hp} 点体力 <span>·</span> {rulesetName(h.pack)}
        </div>
        <h2 id="dialog-title">{h.name}</h2>
        {h.pack !== 'standard' && <a className="rules-source" href={packSources[h.pack]} target="_blank" rel="noreferrer">查阅此包规则出处 ↗</a>}
        {h.skills.map((s) => (
          <div className="skill" key={s.name}>
            <h3>{s.name}</h3>
            <p>{s.description}</p>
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
    text: '建房时选择人数和选将方式。标准抽选可用标准 25 将、标准加单包或完整六包。自由选将开放全部武将，主公先选，之后按座次公开锁定，每将限一席。玩家可旁观、亲自落座或带模型入席，坐满后由房主开战。',
  },
  {
    icon: 'flag',
    title: '身份与胜负',
    text: '主公开局亮明身份，其他人阵亡时亮身份。反贼和内奸都阵亡，主公与忠臣获胜。主公阵亡时，如果只剩内奸一人存活，内奸获胜，否则反贼获胜。打满 120 轮仍未分胜负则和局。',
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
    text: '有人亲自参战时，旁观者只能看公开牌面。纯模型桌可以看全桌明牌，也可以跟随一个座位。无人观看后停止发起新的模型请求，回房可继续。用原浏览器重新打开邀请链接可以找回座位。房间连续 24 小时无状态更新后过期。',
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
  const [tab, setTab] = useState('玩法')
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
        <div className="illustrated-deck">
          {Object.entries(tab==='卡牌'?cardMeta:militaryRules).map(([name, info]) => (
            <button key={name} type="button" className="gallery-card"
              aria-label={'查看'+name+'的牌面与效果'} onClick={()=>open({type:'card',initial:name})}>
              <CardArt name={name} sizes="(max-width: 550px) 43vw, 170px" />
              <span className="gallery-caption"><small>{info.type}</small><strong>{name}</strong></span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
