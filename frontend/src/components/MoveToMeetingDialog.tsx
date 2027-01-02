import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material'
import { useState } from 'react'
import { ApiError } from '../api/client'
import { watchlistApi } from '../api/watchlist'
import type { Meeting } from '../api/types'
import { useDateDisplay } from '../settings/useDateDisplay'
import { formatMeetingDate } from '../utils/date'
import { MonthCalendar } from './MonthCalendar'

interface Props {
  entryId: string
  meetings: Meeting[]
  onClose: () => void
  onMoved: () => void
}

export function MoveToMeetingDialog({ entryId, meetings, onClose, onMoved }: Props) {
  const { dateStyle } = useDateDisplay()
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const selected = meetings.find((meeting) => meeting.date === selectedDate) ?? null

  const handleMove = async () => {
    if (!selected) return
    setError(null)
    try {
      await watchlistApi.moveToMeeting(entryId, selected.id)
      onMoved()
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      slotProps={{ paper: { sx: { mx: 2, width: 'calc(100% - 32px)' } } }}
    >
      <DialogTitle>Move to meeting</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <MonthCalendar
            meetingDates={new Set(meetings.map((meeting) => meeting.date))}
            selected={selectedDate}
            onSelect={setSelectedDate}
          />
          {selected && (
            <Typography variant="body2" color="text.secondary">
              Selected: {formatMeetingDate(selected.date, dateStyle)}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleMove} disabled={!selected}>
          Assign
        </Button>
      </DialogActions>
    </Dialog>
  )
}
