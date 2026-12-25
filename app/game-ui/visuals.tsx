import { heroImage, portraitByIndex, portraitByName } from './public-portrait'
export { heroAsset,heroImage } from './public-portrait'
import type { CSSProperties } from 'react'

const paths = {
  hall: 'M3 9 12 3l9 6M5 10h14M6 11v8m4-8v8m4-8v8m4-8v8M3 21h18',
  heroes:
    'M5 4h12a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2V5m2 11h13M9 9a2 2 0 1 1 4 0 2 2 0 0 1-4 0m-1 5c1-3 5-3 6 0',
  book: 'M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1ZM12 6v14',
  plus: 'M12 5v14M5 12h14',
  enter: 'M13 4h6v16h-6M3 12h11m-4-4 4 4-4 4',
  arrow: 'M4 12h15m-5-5 5 5-5 5',
  chev: 'm9 5 7 7-7 7',
  down: 'm6 9 6 6 6-6',
  back: 'M20 12H4m6-6-6 6 6 6',
  user: 'M9 7a3 3 0 1 1 6 0 3 3 0 0 1-6 0m-4 13v-2a7 7 0 0 1 14 0v2',
  users:
    'M7 8a3 3 0 1 1 6 0 3 3 0 0 1-6 0M3 20v-2a7 7 0 0 1 14 0v2m-1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5',
  swords:
    'm3 3 4 1 12 13-2 2L4 7ZM14 20l6-6m-2 4 3 3M21 3l-4 1-6 7m-2 3-4 5-2-2 5-5m2 8-6-6m2 4-3 3',
  fan: 'M3 7c5-5 13-5 18 0l-9 14ZM6 5l6 16m6-16-6 16m0-18v18',
  flag: 'M5 21V3m0 1c5-4 9 4 14 0v8c-5 4-9-4-14 0',
  cards: 'M8 4h11v16H8ZM5 6l-2 1 3 14 3-1m5-12 2 3-2 3-2-3Z',
  search: 'M4 10a6 6 0 1 1 12 0 6 6 0 0 1-12 0m10.5 4.5 6 6',
  close: 'm6 6 12 12m0-12L6 18',
  stack: 'm3 8 9-5 9 5-9 5Zm0 5 9 5 9-5M3 17l9 5 9-5',
  copy: 'M8 8h12v13H8ZM16 8V3H3v14h5',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm7 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  chip: 'M6 6h12v12H6ZM9 2v4m6-4v4m-6 12v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4m-9-6h6v6H9Z',
  play: 'm7 4 13 8-13 8Z',
  check: 'm4 12 5 5L20 6',
  heart: 'M12 20 4 12C-1 5 7 1 12 7c5-6 13-2 8 5Z',
  info: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0m9-1v6m0-10v1',
  menu: 'M3 6h18M3 12h18M3 18h18',
  sound: 'M3 10h4l5-5v14l-5-5H3Zm12-2c3 2 3 6 0 8m3-11c5 4 5 10 0 14',
  help: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0Zm6-3a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 2v1',
  crown: 'm3 7 5 4 4-7 4 7 5-4-3 11H6ZM6 21h12',
  bolt: 'm13 2-9 12h7l-1 8 10-13h-8Z',
  time: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0Zm9-5v5l3 2',
  scroll:
    'M5 3h13a2 2 0 0 1 2 2v4h-4V6a3 3 0 0 0-3-3m3 6v9a3 3 0 0 1-3 3H5a2 2 0 0 1-2-2v-3h10v2a3 3 0 0 0 3 3M6 3v13',
} as const

export type IconName = keyof typeof paths
export function Icon({
  name,
  size = 20,
  className = '',
}: {
  name: IconName
  size?: number
  className?: string
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}

export function Emblem({ small = false }: { small?: boolean }) {
  return (
    <span className={'emblem' + (small ? ' small' : '')} aria-hidden="true">
      <svg viewBox="0 0 48 48" fill="none">
        <path
          d="m24 3 18 9v22l-18 11-18-11V12Z"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path
          d="M12 16h24M15 23h18M12 31h24m-20-17v18m16-18v18M23 12v25m3-26v25"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="square"
        />
      </svg>
    </span>
  )
}

export function Portrait({
  index,
  className = '',
  style = {},
}: {
  index: number
  className?: string
  style?: CSSProperties
}) {
  const hero = portraitByIndex(index)
  if (!hero) return null
  const asset = heroImage(hero.name,hero.faction)
  return (
    <span
      aria-hidden="true"
      className={'portrait ' + (asset.startsWith('data:')?'portrait-nameplate ':'') + className}
      style={{
        backgroundImage: `url("${asset}")`, backgroundSize: 'cover', backgroundPosition:'center',
        ...style,
      }}
    />
  )
}

/** Compact portrait for summaries. Pass only names this viewer may see. */
export function PortraitBadge({names}:{names:string[]}) {
  const members=names.flatMap(name=>portraitByName(name)??[])
  if (!members.length) return null
  if (members.length===1) return <Portrait index={members[0].portrait}/>
  return <span className="portrait" aria-hidden="true" style={{display:'flex',backgroundImage:'none'}}>
    {members.map((h,i)=><span key={i} style={{flex:1,backgroundImage:`url("${heroImage(h.name,h.faction)}")`,
      backgroundSize:'cover',backgroundPosition:'center'}}/>)}
  </span>
}

export function Heading({
  eyebrow,
  title,
  right,
}: {
  eyebrow: string
  title: string
  right?: React.ReactNode
}) {
  return (
    <div className="section-heading">
      <div>
        <div className="eyebrow">
          <span />
          {eyebrow}
        </div>
        <h2>{title}</h2>
      </div>
      {right}
    </div>
  )
}
