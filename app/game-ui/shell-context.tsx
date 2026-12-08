import { createContext, useContext } from 'react'

export type AuthProfile = {
  uid: string
  handle: string
  signature?: string
}

export type ActiveRoomSummary = {
  code: string
  phase: 'lobby' | 'playing' | 'ended' | 'closed'
  mode?: string
}

export type HallCommand =
  | { id: number; kind: 'tab'; tab: 'home' | 'heroes' | 'rules' | 'table' }
  | { id: number; kind: 'create' }
  | { id: number; kind: 'join'; code?: string }
  | { id: number; kind: 'openRoom'; code: string }

export type ShellBridge = {
  authUser: AuthProfile | null
  setAuthUser: (u: AuthProfile | null) => void
  activeRoom: ActiveRoomSummary | null
  setActiveRoom: (r: ActiveRoomSummary | null) => void
  search: string
  hallHidden: boolean
  onHallCommand: (listener: (cmd: HallCommand) => void) => () => void
  navigate: (href: string) => void
  returnToRoom: () => void
  openCreateRoom: () => void
}

export const ShellContext = createContext<ShellBridge | null>(null)

export function useShellBridge() {
  return useContext(ShellContext)
}
