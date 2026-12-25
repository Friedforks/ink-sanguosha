/** A seat-relative, already visibility-filtered effect. Seat numbers are zero-based. */
export interface SeatStatus {
  id: string
  label: string
  detail: string
  tone?: 'positive' | 'negative' | 'neutral'
  sourceSeat?: number
  /** Public distance change for this effect. Subtract out when acting and add in when targeted. */
  distance?: { out: number; in: number }
  value?: string | number
}
