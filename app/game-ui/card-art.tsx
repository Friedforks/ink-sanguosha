import { paperCardImage } from './paper-faces'
import './card-art.css'

/** Surrounding buttons and captions carry the accessible name and rules. */
export default function CardArt({
  name,
  className = '',
}: {
  name: string
  className?: string
  sizes?: string
}) {
  const src = paperCardImage(name)
  if (!src) return null
  return <img className={'painted-card-art ' + className} src={src}
    data-paper-card={name} alt="" loading="lazy" draggable={false} />
}
