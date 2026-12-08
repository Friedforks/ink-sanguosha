import type { CSSProperties, ReactNode } from 'react'
import CardArt from '../../app/game-ui/card-art'
import type { Game } from '../../app/game-ui/types'
import { releasedPlays } from '../../app/game-ui/public-play-pile'

const suits: Record<string, string> = { 红桃:'♥', 方块:'♦', 梅花:'♣', 黑桃:'♠' }
const ranks: Record<number, string> = { 1:'A', 11:'J', 12:'Q', 13:'K' }
export function CenterPlayStage({ game, released, progress, children }: {
  game: Game; released: number; progress?: ReactNode; children: ReactNode
}) {
  const plays = releasedPlays(game.reveals, released, game.lastCard, game.lastPlay)
  return <div className="table-center center-play-stage" data-center-stage>
    {progress}
    <div data-play-stack className="center-play-pile" aria-label="最近打出的公开牌">
      {plays.map((item, i) => {
        const depth = plays.length - i - 1
        const tilt = [5, -5, -10, -13, -16][depth]
        const from = item.seat === undefined ? '' : (item.seat + 1) + '号席' + (item.response ? '响应' : '使用')
        return <div key={item.key} data-play-name={item.name} className="center-play-card"
          aria-label={from + item.name + (item.conversion ? '，' + item.conversion : '')}
          title={from + ' ' + item.name + (item.conversion ? ' · ' + item.conversion : '')}
          style={{'--depth':depth,'--tilt':tilt+'deg',zIndex:i+1} as CSSProperties}>
          <CardArt name={item.name} sizes="100px" className="center-play-art" />
          {item.face && <small data-red={['红桃','方块'].includes(item.face.suit) || undefined}>
            {ranks[item.face.rank] ?? item.face.rank}{suits[item.face.suit]}
          </small>}
          <b>{item.name}</b>
          {item.conversion && <i>转化</i>}
        </div>
      })}
    </div>
    {children}
  </div>
}

