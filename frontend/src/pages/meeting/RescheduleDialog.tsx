import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from '@mui/material'
import { useState } from 'react'
import { ApiError } from '../../api/client'
import { meetingsApi } from '../../api/meetings'
import type { ClubMember, MeetingWithPicks } from '../../api/types'
import { MemberBadge } from '../../components/MemberBadge'
import { MonthCalendar } from '../../components/MonthCalendar'
import { useDateDisplay } from '../../settings/useDateDisplay'
import { formatMeetingDate } from '../../utils/date'

interface Props {
  meeting: MeetingWithPicks
  clubMeetings: MeetingWithPicks[]
  members: ClubMember[]
  onClose: () => void
  /** [survivingMeetingId] is the meeting left to show, which is another one after moving into it. */
  onRescheduled: (survivingMeetingId: string) => void
}

/** Moving to a day that already has a meeting merges this one into it. */
export function RescheduleDialog({ meeting, clubMeetings, members, onClose, onRescheduled }: Props) {
  const { dateStyle } = useDateDisplay()
  const [selectedDate, setSelectedDate] = useState(meeting.date)
  const [chosenMeetingId, setChosenMeetingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSelectedDate = clubMeetings.filter((m) => m.date === selectedDate && m.id !== meeting.id)
  const other = onSelectedDate.find((m) => m.id === chosenMeetingId) ?? onSelectedDate[0] ?? null
  const isOwnDate = selectedDate === meeting.date
  const shown = other ?? (isOwnDate ? meeting : null)
  const sameTurn = other !== null && other.assignedMemberId === meeting.assignedMemberId

  const summaryOf = (m: MeetingWithPicks) => {
    const count = m.movies.length + m.episodes.length
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        {m.assignedMemberId && (
          <MemberBadge member={members.find((member) => member.memberId === m.assignedMemberId)} />
        )}
        <span>{count === 0 ? 'No picks' : count === 1 ? '1 pick' : `${count} picks`}</span>
      </Stack>
    )
  }

  const run = async (action: () => Promise<unknown>, survivingMeetingId = meeting.id) => {
    setError(null)
    setSaving(true)
    try {
      await action()
      onRescheduled(survivingMeetingId)
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
      setSaving(false)
    }
  }

  const handleMove = () =>
    other
      ? run(() => meetingsApi.merge(other.id, meeting.id), other.id)
      : run(() => meetingsApi.postpone(meeting.id, selectedDate))

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      slotProps={{ paper: { sx: { mx: 2, width: 'calc(100% - 32px)' } } }}
    >
      <DialogTitle>Move, swap, or merge</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <MonthCalendar
            meetingDates={new Set(clubMeetings.map((m) => m.date))}
            selected={selectedDate}
            onSelect={setSelectedDate}
            initialDate={meeting.date}
            allowFreeDays
          />
          {onSelectedDate.length > 1 && (
            <TextField
              select
              size="small"
              label="Meeting"
              value={other?.id ?? ''}
              onChange={(e) => setChosenMeetingId(e.target.value)}
            >
              {onSelectedDate.map((m) => (
                <MenuItem key={m.id} value={m.id}>
                  {summaryOf(m)}
                </MenuItem>
              ))}
            </TextField>
          )}
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minHeight: 24, typography: 'body2' }}>
            <Box component="span" sx={{ fontWeight: 500 }}>
              {formatMeetingDate(selectedDate, dateStyle)}
            </Box>
            {shown && summaryOf(shown)}
          </Stack>
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="outlined"
              sx={{ flex: '1 1 auto', minWidth: 0, px: 0.5, whiteSpace: 'nowrap' }}
              disabled={saving || (isOwnDate && other === null)}
              onClick={handleMove}
            >
              Move
            </Button>
            <Button
              size="small"
              variant="outlined"
              sx={{ flex: '1 1 auto', minWidth: 0, px: 0.5, whiteSpace: 'nowrap' }}
              disabled={saving || other === null || sameTurn}
              onClick={() => other && run(() => meetingsApi.swap(meeting.id, other.id))}
            >
              Swap
            </Button>
            <Button
              size="small"
              variant="outlined"
              sx={{ flex: '1 1 auto', minWidth: 0, px: 0.5, whiteSpace: 'nowrap' }}
              disabled={saving || other === null}
              onClick={() => other && run(() => meetingsApi.merge(meeting.id, other.id))}
            >
              Merge from
            </Button>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}
