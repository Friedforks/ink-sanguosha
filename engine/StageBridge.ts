export type StagePoint = { x: number; y: number }
export type StageBounds = StagePoint & { width: number; height: number }
export type StageLayer = 'foreground' | 'background'
export type StageAnchor =
  | { kind: 'seat' | 'hand' | 'equipment' | 'judgment'; seat: number }
  | { kind: 'card'; id: number | string }
  | { kind: 'deck' | 'center' }

const anchors = '.round-seat[data-seat],[data-hand-anchor],[data-hand-card],[data-seat-zone],[data-deck-anchor],[data-center-stage],.table-center,.stock-card,.hand-row'
const anchorKey = (anchor: StageAnchor) =>
  'seat' in anchor ? anchor.kind + '/' + anchor.seat : 'id' in anchor ? 'card/' + anchor.id : anchor.kind

/** All coordinates are CSS pixels. DPR belongs to the renderer and never enters projection. */
export class StageBridge {
  private readonly observed: ResizeObserver
  private readonly changes: MutationObserver
  private nodes = new Map<string, Element>()
  // The local card can leave React's hand before the committed public play arrives.
  // Remember its last click position, scoped to this seat, match and viewport size.
  private selectedCards = new Map<number, {seat:number; point:StagePoint; width:number; height:number}>()
  private frame = 0
  private listeners = new Set<() => void>()
  private readonly viewport: VisualViewport | null

  constructor(
    readonly stage: HTMLElement,
    readonly workspace: HTMLElement,
    readonly background: HTMLElement,
    readonly foreground: HTMLElement,
  ) {
    this.observed = new ResizeObserver(this.schedule)
    this.changes = new MutationObserver(records => {
      if (records.some(record => record.type === 'attributes' ||
        [...record.addedNodes, ...record.removedNodes].some(node =>
          node instanceof Element && (node.matches(anchors) || node.querySelector(anchors))))) {
        this.collect()
        this.schedule()
      }
    })
    this.collect()
    this.changes.observe(workspace, {subtree:true,childList:true,attributes:true,
      attributeFilter:['data-seat','data-hand-card','data-hand-anchor','data-seat-zone','data-owner-seat','data-personal-seat','hidden','inert']})
    window.addEventListener('resize', this.schedule)
    window.addEventListener('scroll', this.schedule, true)
    workspace.addEventListener('click', this.rememberHandCard, true)
    workspace.addEventListener('transitionend', this.schedule)
    this.viewport = window.visualViewport
    this.viewport?.addEventListener('resize', this.schedule)
    this.viewport?.addEventListener('scroll', this.schedule)
  }

  private collect() {
    this.nodes.clear()
    this.observed.disconnect()
    for (const el of [this.stage, this.workspace, this.background, this.foreground]) this.observed.observe(el)
    const register = (key: string, element?: Element | null) => {
      if (!element) return
      this.nodes.set(key, element)
      this.observed.observe(element)
    }
    register('center', this.stage.querySelector('[data-center-stage],.table-center'))
    register('deck', this.workspace.querySelector('.field-deck') ?? this.stage.querySelector('.stock-card') ?? this.workspace.querySelector('[data-deck-anchor]'))
    for (const el of this.stage.querySelectorAll<HTMLElement>('.round-seat[data-seat]')) {
      register('seat/' + el.dataset.seat, el)
      register('hand/' + el.dataset.seat, el.querySelector('[data-hand-anchor]'))
    }
    for (const el of this.stage.querySelectorAll<HTMLElement>('[data-seat-zone]')) {
      const zone = el.dataset.seatZone === 'equip' ? 'equipment/' : 'judgment/'
      register(zone + el.dataset.ownerSeat, el)
    }
    for (const el of this.workspace.querySelectorAll<HTMLElement>('[data-personal-seat] .hand-row')) {
      register('personal/' + el.closest<HTMLElement>('[data-personal-seat]')?.dataset.personalSeat, el)
    }
    for (const el of this.workspace.querySelectorAll<HTMLElement>('[data-hand-card]')) register('card/' + el.dataset.handCard, el)
  }

  private rememberHandCard = (event:MouseEvent) => {
    if (!(event.target instanceof Element)) return
    const card=event.target.closest<HTMLElement>('[data-hand-card]')
    const owner=card?.closest<HTMLElement>('[data-personal-seat]')
    if (!owner || !card) return
    const id=Number(card.dataset.handCard), seat=Number(owner.dataset.personalSeat)
    const point=this.point({kind:'card',id})
    if (!Number.isInteger(id) || !Number.isInteger(seat) || !point) return
    if (this.selectedCards.size >= 32) this.selectedCards.clear()
    this.selectedCards.set(id,{seat,point,width:this.foreground.clientWidth,height:this.foreground.clientHeight})
  }

  /** Only a publicly confirmed physical cost can claim the local card position. */
  takeHandOrigin(seat:number, publicIds:readonly number[]):StagePoint | undefined {
    let origin:StagePoint | undefined
    for (const id of publicIds) {
      const memory=this.selectedCards.get(id)
      if (!memory || memory.seat!==seat) continue
      this.selectedCards.delete(id)
      if (memory.width===this.foreground.clientWidth && memory.height===this.foreground.clientHeight)
        origin ??= memory.point
    }
    return origin
  }

  private schedule = () => {
    if (!this.frame) this.frame = requestAnimationFrame(() => {
      this.frame = 0
      for (const listener of this.listeners) listener()
    })
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  bounds(anchor: StageAnchor, layer: StageLayer = 'foreground'): StageBounds | undefined {
    let node = this.nodes.get(anchorKey(anchor))
    if (anchor.kind === 'hand') {
      const row = this.nodes.get('personal/' + anchor.seat)
      if (row && !row.closest('[hidden],[inert]')) {
        const rect = row.getBoundingClientRect()
        if (rect.width && rect.height && rect.top < innerHeight && rect.bottom > 0 && rect.left < innerWidth && rect.right > 0) node = row
      }
    }
    if (!node && 'seat' in anchor) node = this.nodes.get('seat/' + anchor.seat)
    if (!node && (anchor.kind === 'center' || anchor.kind === 'deck')) node = this.stage
    if (!node) return
    const r = node.getBoundingClientRect()
    if (!r.width || !r.height) return
    const view = this[layer].getBoundingClientRect()
    if (!view.width || !view.height) return
    const sx = this[layer].clientWidth / view.width
    const sy = this[layer].clientHeight / view.height
    return { x:(r.left + r.width / 2 - view.left) * sx, y:(r.top + r.height / 2 - view.top) * sy,
      width:r.width * sx, height:r.height * sy }
  }

  point(anchor: StageAnchor, layer: StageLayer = 'foreground'): StagePoint | undefined {
    return this.bounds(anchor, layer)
  }

  destroy() {
    cancelAnimationFrame(this.frame)
    this.changes.disconnect()
    this.observed.disconnect()
    window.removeEventListener('resize', this.schedule)
    window.removeEventListener('scroll', this.schedule, true)
    this.workspace.removeEventListener('transitionend', this.schedule)
    this.viewport?.removeEventListener('resize', this.schedule)
    this.viewport?.removeEventListener('scroll', this.schedule)
    this.workspace.removeEventListener('click', this.rememberHandCard, true)
    this.selectedCards.clear()
    this.nodes.clear()
    this.listeners.clear()
  }
}
