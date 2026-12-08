const shape = 'M10.4 1.2c-3.7.4-7.3 3.3-7.3 7.1 0 2.5 1.8 4.3 4.2 4.3 2.4 0 4.2-1.9 4.2-4.1 0-2-1.1-3.1-2.7-3.9-.9-.5-.9-1.5 1.6-3.4Z'

export function HpMagatama({ hp, maxHp }: { hp: number; maxHp: number }) {
  const label = maxHp > 0 ? '体力 ' + hp + ' / ' + maxHp : '体力未确定'
  const numeric = maxHp > 5 || hp < 0 || maxHp < 1
  const count = numeric ? 1 : maxHp
  return <span className="hp-magatama" data-critical={hp === 1 || undefined}
    title={label} role="img" aria-label={label}>
    {Array.from({ length: count }, (_, i) => (
      <svg key={i} className="hp-jewel" data-full={(numeric ? hp > 0 : i < hp) || undefined}
        viewBox="0 0 14 14" aria-hidden="true">
        <path className="hp-outline" d={shape} />
        <path className="hp-trail" d={shape} />
        <path className="hp-ink" d={shape} />
        <circle className="hp-shine" cx="7.1" cy="8.7" r="1.12" />
      </svg>
    ))}
    {numeric && <b>{maxHp > 0 ? hp + '/' + maxHp : '–'}</b>}
  </span>
}

export default HpMagatama

