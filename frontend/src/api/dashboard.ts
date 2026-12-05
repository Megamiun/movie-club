import { api } from './client'
import type { DashboardStats } from './types'

export const dashboardApi = {
  get: (clubId: string, from?: string, to?: string) => {
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    const query = params.toString()
    return api.get<DashboardStats>(`/clubs/${clubId}/dashboard${query ? `?${query}` : ''}`)
  },
}
