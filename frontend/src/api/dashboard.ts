import { api } from './client'
import type { DashboardStats } from './types'

export const dashboardApi = {
  get: (clubId: string, from?: string, to?: string, includeUnrated = false, memberId?: string | null) => {
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    if (includeUnrated) params.set('includeUnrated', 'true')
    if (memberId) params.set('memberId', memberId)
    const query = params.toString()
    return api.get<DashboardStats>(`/clubs/${clubId}/dashboard${query ? `?${query}` : ''}`)
  },
}
