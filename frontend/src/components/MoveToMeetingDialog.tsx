import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material'
import { useState } from 'react'
import { ApiError } from '../api/client'
import { watchlistApi } from '../api/watchlist'
import type { Meeting } from '../api/types'
import { useDateDisplay } from '../settings/useDateDisplay'
import { formatMeetingDate } from '../utils/date'
import { useToday } from '../hooks/useToday'

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const yearOf = (date: string) => Number(date.slice(0, 4))
const monthOf = (date: string) => Number(date.slice(5, 7)) - 1
const dayOf = (date: string) => Number(date.slice(8, 10))

interface Props {
  entryId: string
  meetings: Meeting[]
  onClose: () => void
  onMoved: () => void
}

/** A month grid with each meeting's date circled -- opens on the current month, arrows step through the rest. */
export function MoveToMeetingDialog({ entryId, meetings, onClose, onMoved }: Props) {
  const { dateStyle } = useDateDisplay()
  const now = useToday()
  const [viewYear, setViewYear] = useState(now.getFullYear())
  const [viewMonth, setViewMonth] = useState(now.getMonth())
  const [meetingId, setMeetingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const meetingByDay = new Map<number, Meeting>()
  for (const meeting of meetings) {
    if (yearOf(meeting.date) === viewYear && monthOf(meeting.date) === viewMonth) {
      meetingByDay.set(dayOf(meeting.date), meeting)
    }
  }
  const selected = meetings.find((meeting) => meeting.id === meetingId) ?? null

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ]
  const yearOptions = [
    ...new Set([
      now.getFullYear(),
      now.getFullYear() + 1,
      viewYear,
      ...meetings.map((meeting) => yearOf(meeting.date)),
    ]),
  ].sort((a, b) => a - b)
  const monthNames = Array.from({ length: 12 }, (_, index) =>
    new Date(2000, index, 1).toLocaleString('en-US', { month: 'long' }),
  )

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth())
  }

  const handleMove = async () => {
    if (!meetingId) return
    setError(null)
    try {
      await watchlistApi.moveToMeeting(entryId, meetingId)
      onMoved()
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Move to meeting</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <IconButton size="small" onClick={() => stepMonth(-1)} aria-label="Previous month">
              <ChevronLeftIcon />
            </IconButton>
            <Stack direction="row" spacing={1}>
              <Select
                variant="standard"
                disableUnderline
                value={viewMonth}
                onChange={(event) => setViewMonth(Number(event.target.value))}
              >
                {monthNames.map((name, index) => (
                  <MenuItem key={name} value={index}>
                    {name}
                  </MenuItem>
                ))}
              </Select>
              <Select
                variant="standard"
                disableUnderline
                value={viewYear}
                onChange={(event) => setViewYear(Number(event.target.value))}
              >
                {yearOptions.map((year) => (
                  <MenuItem key={year} value={year}>
                    {year}
                  </MenuItem>
                ))}
              </Select>
            </Stack>
            <IconButton size="small" onClick={() => stepMonth(1)} aria-label="Next month">
              <ChevronRightIcon />
            </IconButton>
          </Stack>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5, justifyItems: 'center' }}>
            {WEEKDAY_LABELS.map((label) => (
              <Typography key={label} variant="caption" color="text.secondary">
                {label}
              </Typography>
            ))}
            {cells.map((day, index) => {
              if (day === null) return <Box key={`blank-${index}`} />
              const meeting = meetingByDay.get(day)
              const isSelected = meeting !== undefined && meeting.id === meetingId
              return (
                <ButtonBase
                  key={day}
                  disabled={!meeting}
                  onClick={() => meeting && setMeetingId(meeting.id)}
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    fontSize: '0.875rem',
                    border: meeting ? 2 : 0,
                    borderColor: 'primary.main',
                    bgcolor: isSelected ? 'primary.main' : 'transparent',
                    color: isSelected ? 'primary.contrastText' : meeting ? 'text.primary' : 'text.disabled',
                    fontWeight: meeting ? 600 : 400,
                  }}
                >
                  {day}
                </ButtonBase>
              )
            })}
          </Box>
          {selected && (
            <Typography variant="body2" color="text.secondary">
              Selected: {formatMeetingDate(selected.date, dateStyle)}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleMove} disabled={!meetingId}>
          Assign
        </Button>
      </DialogActions>
    </Dialog>
  )
}
