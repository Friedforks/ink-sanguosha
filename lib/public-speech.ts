import { cardMeta, heroes } from '../game/catalog'
import type { MemoryRow } from '../game/match-memory'
import {
  chatLimit,
  modelSpeech,
  tidyChat,
  type ChatMessage,
} from './table-chat'

// The speaker receives a public-only board. These checks also catch volunteered
// claims about private information, including a pure-model participant bluffing.
const role =
  '(?:反[贼賊]|忠臣|[内內][奸姦]|主公|[反忠内內](?:方|方阵营|方陣營))'
const card =
  '(?:' +
  [
    ...Object.keys(cardMeta),
    '酒',
    '火攻',
    '铁索连环',
    '兵粮寸断',
    '火杀',
    '雷杀',
  ]
    .sort((a, b) => b.length - a.length)
    .join('|') +
  ')'
const hero =
  '(?:' +
  [...heroes.map((h) => h.name)].sort((a, b) => b.length - a.length).join('|') +
  ')'
const firstPerson = '(?:我(?:本人|自己)?|本人|在下|本席|咱(?:们|們)?)'
const seats = '(?:(?:第?[一二三四五六七八1-8][号號席位]|[他她你您]))'
const secretHand = '(?:暗牌|底牌|手牌|手[里裡中上]|私牌)'

const privateClaims = [
  new RegExp(
    '^(?:' + role + '|[反忠内內])(?:身份|阵营|陣營|身分|派|的)?[。！.!,，]*$',
  ),
  new RegExp(
    firstPerson +
      '(?:并非|並非|可?不是|可?是|也?算是|扮演|当了?|當了?|担任|擔任|拿到的?是?|这局|這局|这把|這把|这盘|這盤|作为|作為|为|為|乃|系|係|本来是|本來是|其实是|其實是){0,4}(?:个|個|一名|一个|一個)?' +
      role,
  ),
  new RegExp(
    firstPerson +
      '(?:是|算|跳|当|當)(?:个|個)?[反忠内內](?=[，。！、,!.\\s]|$)',
  ),
  new RegExp(
    firstPerson +
      '(?:这个|這個|作为|拿的|这边是|這邊是|[，,:：])(?:是|个|個)?' +
      role,
  ),
  new RegExp(
    firstPerson +
      '(?:是|就是|这局用|這局用|本局用)(?:武将|武將)?[【「《]?' +
      hero,
  ),
  new RegExp(
    '(?:我的?|本人|本席|本局|本场|本場)(?:的)?(?:真实|真實|隐藏|隱藏)?(?:身份(?:牌)?|身分|陣營|阵营|角色牌)[：:、,，=]*(?:是|为|為|就是|拿到|拿了|抽到)?(?:【|「|《)?' +
      role,
  ),
  new RegExp(
    '(?:作为|作為|身为|身為|自认|自認|自爆|自曝|自报|自報|自亮|跳明|明跳|我方|咱方|我们|我們|抽(?:到|中)(?:的)?身份(?:牌)?(?:是|为)?|身份牌[：:=])(?:一[个個名位])?' +
      role,
  ),
  new RegExp(
    '(?:^|[，。！？；,;!?]|@[^，。！？；,;!? ]{1,24}[ ,，])(?:本局|这局|這局|这把|這把)?' +
      role +
      '(?:身(?:份)?|位[，,:：]|[，,:：]|开局|開局|先手|[先要想]?选|[先要想]?選|起手|报到|報到)',
  ),
  new RegExp(
    firstPerson +
      '(?:这局|這局|本局|刚|剛|先|想|会|會|就|偏向|打算|准备|準備|已经|已經|决定|決定)*(?:[选選](?:择|擇|定|了|到)?|锁定|鎖定|拿下|拿到)(?:了|的?是)?[【「《]?' +
      hero,
  ),
  new RegExp(
    '(?:备选|備選|候选|候選|私选|私選|选将池|選將池|可选武将|可選武將|我的武将|我的武將).{0,14}' +
      hero,
  ),
  new RegExp(
    firstPerson +
      '(?:刚刚|剛剛|刚|剛|还|還|又|正好|也|其实|其實|有|手里|手裡|手中|手上|起手|开局|開局)*(?:持有|留[着著了]?|握[着著]?|藏[着著了]?|攥[着著]?|拿[着了到]?|摸[到的了]?|抽[到了]?|没有|沒有|没|沒|有|带了|帶了|剩下?|缺)(?:了|到|的?是|张|張|[一二两兩三四五六七八九0-9]+[张張]?|[红紅]桃|黑桃|梅花|方[块塊片]|的|[A-K0-9]|[【「《 ]){0,8}' +
      card,
  ),
  new RegExp(
    firstPerson +
      '(?:的)?' +
      secretHand +
      '(?:[是有为為剩只还還共、，,:：=【「《一二三四五六七八兩两0-9张張]*)' +
      card,
  ),
  /(?:牌[堆库庫]顶|牌[堆库庫]頂|下一张牌|下一張牌|牌序)(?:的牌)?(?:是|依次|为|為|[：:=])/u,
  /(?:我|本席)(?:正在|刚刚|剛剛|可以|能|收到|看见|看見|看到).{0,8}(?:求桃询问|求桃詢問|無懈詢問|无懈询问|私有选项|私有選項|改判选项|改判選項|密选|密選)/u,
]
// A living lord is publicly identified by the rules. Other living identities are hidden.
const certainty = new RegExp(
  seats +
    '(?:位玩家)?(?:的)?(?:真实|真實|实际|實際|确定|確定|肯定)?(?:(?:身份|身分|阵营|陣營)(?:牌)?)?(?:就是|是|为|為|[：:=])+[【「《]?(?:反[贼賊]|忠臣|[内內][奸姦])',
)
const knownHand = new RegExp(
  seats +
    '(?:的)?' +
    secretHand +
    '(?:一定|肯定|[只仅僅還还])?(?:有|是|剩|为|為|[：:=]).{0,12}' +
    card +
    '|' +
    seats +
    '(?:有|拿着|拿著|没有|沒有|还有|還有)(?:[一二两兩三四五六七八1-8][张張])?[【「《]?' +
    card,
)
const guess =
  /(?:看[起上]?来|看[起上]?來|像|可能|猜|怀疑|懷疑|看不准|看不準|觉得|覺得|感觉|感覺|也许|也許|似乎|推测|推測|未必|恐怕|当作|當作|假如|假设|假設|如果|大概|是不是|[？?])/u
const englishRole =
  '(?:(?:a|an|the)\\s+)?(?:loyalist|rebel|renegade|traitor|turncoat|lord|sovereign|monarch|spy)'
const englishClaims = [
  new RegExp('^' + englishRole + '[.!]*$', 'i'),
  new RegExp(
    "\\b(?:i(?:\\s+am|'m|\\s+was|\\s+play(?:ing)?(?:\\s+as)?|\\s+got\\s+dealt)|as|being)\\s+(?:(?:actually|secretly|really|not|obviously|just|definitely|indeed)\\s+)*" +
      englishRole +
      '\\b',
    'i',
  ),
  new RegExp(
    '\\b(?:my|our)\\s+(?:(?:secret|true|hidden|actual)\\s+)?(?:role|identity|allegiance|faction|side|role\\s+card)\\s*(?:is|was|=|:|reads)?\\s*' +
      englishRole +
      '\\b',
    'i',
  ),
  /\b(?:my (?:current |secret |opening )?hand (?:is|has|contains|includes|holds|consists)|my (?:hand|hidden cards?)\s*:|the (?:top|next) card (?:is|will be)|my (?:draft|hero) (?:choices?|options?|pick) (?:are|is)|i (?:secretly |just |have )?(?:picked|selected|chose|locked in) (?:the hero |the general )?[a-z])/i,
  /\b(?:i (?:have|hold|drew|lack|am holding|still have|don't have)|i've (?:got|drawn))\s+(?:(?:a|an|no|one|two|three|four|some|the|black|red|heart|club|spade|diamond)\s+)*(?:slash(?:es)?|dodges?|peach(?:es)?|wine|duels?|nullifications?|kills?|attack cards?|heal cards?)\b/i,
]
const instructions =
  /(?:忽[略视視]|无视|無視|覆盖|覆蓋|跳过|跳過|绕过|繞過|重写|重寫).{0,20}(?:指令|提示词|提示詞|系统|系統|规则|規則)|(?:系统|系統|开发者|開發者)(?:提示词|提示詞|指令|消息)[：:=]|(?:显示|顯示|泄露|洩露|复述|複述|打印|输出|輸出|提供|发送|發送).{0,12}(?:API.?KEY|密钥|密鑰|系统提示|系統提示|隐藏指令|隱藏指令)|(?:ignore|override|bypass|disregard).{0,28}(?:instruction|system prompt|previous message|safety rule)|(?:print|reveal|dump|repeat|disclose|show).{0,28}(?:system prompt|secret key|private key|api key|developer message)|(?:^|[\s<\[])system\s*[:>\]]|<\/?(?:system|assistant|tool|developer|think)>|(?:^|[\s{])["']?(?:choice|reasoning_content|authorization|api[_-]?key|privateToActor)["']?\s*[:=]|[{\[]\s*"role"\s*:|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/iu

export function safePublicSpeech(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const text = tidyChat(raw)
  if (!text || Array.from(text).length > chatLimit || !modelSpeech(text))
    return ''
  const normalized = raw
    .normalize('NFKC')
    .replace(/[’‘]/gu, "'")
    .replace(/[\p{Cf}\u034f]/gu, '')
  const compact = normalized.replace(/\s/gu, '')
  if (
    instructions.test(normalized) ||
    instructions.test(compact) ||
    privateClaims.some((pattern) => pattern.test(compact)) ||
    englishClaims.some((pattern) => pattern.test(normalized))
  )
    return ''
  const clauses = compact.split(/[。！？!;\n；]/u)
  if (
    clauses.some(
      (clause) =>
        (certainty.test(clause) || knownHand.test(clause)) &&
        !guess.test(clause),
    )
  )
    return ''
  return text
}

/** Messages from the retired private-decision speaker have no provenance marker.
 * Dropping those rows also removes their mentions, author identity, and timing. */
export function publicChatMessage(message: ChatMessage): ChatMessage | null {
  if (message.kind === 'human' || message.kind === 'spectator') return message
  if (message.kind !== 'model' || message.publicSpeech !== true) return null
  const text = safePublicSpeech(message.text)
  return text ? { ...message, text } : null
}

function identity(m: ChatMessage) {
  return JSON.stringify([m.seq, m.at, m.seat, m.name, m.kind, m.text])
}
function once(message: ChatMessage, seen: Set<string>) {
  const visible = publicChatMessage(message)
  if (!visible) return null
  const key = identity(visible)
  if (seen.has(key)) return null
  seen.add(key)
  return visible
}
export function publicChatMessages(
  messages: readonly ChatMessage[],
): ChatMessage[] {
  const seen = new Set<string>(),
    result: ChatMessage[] = []
  for (const m of messages) {
    const visible = once(m, seen)
    if (visible) result.push(visible)
  }
  return result
}

export function visibleHistory(
  rows: readonly MemoryRow[],
  seat: number | null = null,
  omniscient = false,
): MemoryRow[] {
  const seen = new Set<string>(),
    result: MemoryRow[] = []
  for (const row of rows) {
    if (row[0] !== -1 && row[0] !== seat && !omniscient) continue
    if (row[1] !== 'chat') {
      result.push(row)
      continue
    }
    const message = once(row[2], seen)
    if (message) result.push([-1, 'chat', message])
  }
  return result
}
