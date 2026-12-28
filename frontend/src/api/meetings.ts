import { api } from './client'
import type { Meeting, MeetingPlan, MeetingWithPicks } from './types'

export interface GenerateMeetingsBody {
  from: string
  to: string
  frequency: 'WEEKLY' | 'MONTHLY'
  dayOfWeek?: string
  dayOfMonth?: number
}

export interface MeetingDraft {
  date: string
  assignedMemberId: string
}

export const meetingsApi = {
  list: (clubId: string, year?: number, signal?: AbortSignal) =>
    api.get<MeetingWithPicks[]>(`/clubs/${clubId}/meetings${year ? `?year=${year}` : ''}`, signal),

  listYears: (clubId: string) => api.get<number[]>(`/clubs/${clubId}/meetings/years`),

  create: (clubId: string, date: string, assignedMemberId?: string) =>
    api.post<Meeting>(`/clubs/${clubId}/meetings`, { date, assignedMemberId }),

  generate: (clubId: string, body: GenerateMeetingsBody) =>
    api.post<MeetingPlan>(`/clubs/${clubId}/meetings/generate`, body),

  createBatch: (clubId: string, meetings: MeetingDraft[]) =>
    api.post<Meeting[]>(`/clubs/${clubId}/meetings/batch`, { meetings }),

  get: (meetingId: string) => api.get<MeetingWithPicks>(`/meetings/${meetingId}`),

  postpone: (meetingId: string, date: string) => api.patch<Meeting>(`/meetings/${meetingId}`, { date }),

  swap: (meetingId: string, otherId: string) => api.post<[Meeting, Meeting]>(`/meetings/${meetingId}/swap/${otherId}`),

  merge: (meetingId: string, fromId: string) => api.post<Meeting>(`/meetings/${meetingId}/merge/${fromId}`),

  remove: (meetingId: string) => api.delete<void>(`/meetings/${meetingId}`),
}
