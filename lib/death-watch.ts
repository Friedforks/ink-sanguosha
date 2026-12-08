export type DeathWatchStatus = 'pending' | 'approved' | 'declined' | 'revoked'

export interface DeathWatchRequest {
  id: string
  viewer: number
  target: number
  status: DeathWatchStatus
}

export interface DeathWatchView {
  outgoing?: DeathWatchRequest
  incoming: DeathWatchRequest[]
}
