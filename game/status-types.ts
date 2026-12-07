/** A seat-relative, already visibility-filtered effect. Seat numbers are zero-based. */
export interface SeatStatus {
  id: string
  label: string
  detail: string
  tone?: 'positive' | 'negative' | 'neutral'
  sourceSeat?: number
  value?: string | number
}
