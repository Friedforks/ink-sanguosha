import './card-art.css'

const artwork: Record<string, string> = {
  元戎精械弩:'repeating-crossbow',先天八卦阵:'eight-trigrams',仁王金刚盾:'guardian-shield',
  照月狮子盔:'silver-lion',桐油百韧甲:'rattan-armor',
  '火杀':'flame-strike-v2',
  '雷杀':'thunder-strike-v2',
  '古锭刀':'ancient-saber',
  '朱雀羽扇':'vermilion-fan',
  '藤甲':'rattan-armor',
  '白银狮子':'silver-lion',
  '骅骝':'hualiu',
  '无懈可击·国':'kingdom-counter',
  '以逸待劳':'rested-troops',
  '知己知彼':'know-the-enemy',
  '远交近攻':'distant-alliance',
  '吴六剑':'six-wu-blades',
  '三尖两刃刀':'three-point-blade',
  火攻:'fire-attack',铁索连环:'iron-chain',兵粮寸断:'cut-supply',酒:'wine',
  杀: 'strike',
  闪: 'evade',
  桃: 'peach',
  决斗: 'duel',
  过河拆桥: 'broken-bridge',
  顺手牵羊: 'lead-the-ram',
  无中生有: 'conjure',
  借刀杀人: 'borrowed-blade',
  南蛮入侵: 'southern-host',
  万箭齐发: 'arrow-volley',
  桃园结义: 'peach-oath',
  五谷丰登: 'five-grains',
  无懈可击: 'perfect-counter',
  乐不思蜀: 'palace-feast',
  闪电: 'lightning',
  诸葛连弩: 'repeating-crossbow',
  雌雄双股剑: 'paired-swords',
  青釭剑: 'azure-sword',
  青龙偃月刀: 'green-dragon',
  丈八蛇矛: 'serpent-spear',
  贯石斧: 'stone-axe',
  方天画戟: 'crescent-halberd',
  麒麟弓: 'qilin-bow',
  寒冰剑: 'frost-sword',
  八卦阵: 'eight-trigrams',
  仁王盾: 'guardian-shield',
  的卢: 'dilu',
  绝影: 'shadow-runner',
  爪黄飞电: 'golden-hooves',
  赤兔: 'red-hare',
  大宛: 'dayuan',
  紫骍: 'zixing',
}

export function cardArtPath(name: string, thumbnail = false) {
  const id = artwork[name]
  return id ? '/assets/cards/' + (thumbnail ? 'thumbs/' : '') + id + '.webp' : undefined
}

/** Titles and rules remain accessible as text on the surrounding card. */
export default function CardArt({
  name,
  className = '',
  sizes = '160px',
}: {
  name: string
  className?: string
  sizes?: string
}) {
  const source = cardArtPath(name)
  if (!source) return null
  return (
    // Both sizes are pre-encoded WebP assets served directly by the Worker.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={'painted-card-art ' + className}
      src={source}
      srcSet={cardArtPath(name,true) + ' 240w, ' + source + ' 640w'}
      sizes={sizes}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  )
}
