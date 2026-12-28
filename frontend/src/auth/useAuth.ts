import { createContext, useContext } from 'react'
import type { Member } from '../api/types'

export interface AuthContextValue {
  member: Member | null
  login: (email: string, password: string) => Promise<void>
  register: (inviteToken: string, name: string, username: string, password: string) => Promise<void>
  logout: () => void
  updateMember: (member: Member) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
