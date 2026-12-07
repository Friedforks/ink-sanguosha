import type { Scene } from './score-player'

export const officialTracks = {
  lobby: { id: '33789457', title: '三国杀主题曲', artist: '小田叔' },
  battle: { id: '33789458', title: '舌战群儒', artist: '群星' },
} as const

export const officialAlbum = 'https://music.163.com/album?id=3263218'

export function trackPlayerUrl(id: string, autoplay: boolean) {
  return 'https://music.163.com/outchain/player?type=2&id=' + id + '&auto=' + Number(autoplay) + '&height=66'
}

export function OfficialScore({ scene }: { scene: Scene }) {
  const track = officialTracks[scene]
  return (
    <iframe
      key={track.id}
      className="scene-score-player"
      title={'网易云音乐' + (scene === 'lobby' ? '大厅' : '对局') + '配乐播放器'}
      src={trackPlayerUrl(track.id, true)}
      allow="autoplay; encrypted-media"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  )
}
