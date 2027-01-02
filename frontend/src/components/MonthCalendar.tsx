import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { Box, ButtonBase, IconButton, MenuItem, Select, Stack, Typography } from '@mui/material'
import { useState } from 'react'
import { useToday } from '../hooks/useToday'
import { useDateDisplay } from '../settings/useDateDisplay'
import { formatMeetingDate } from '../utils/date'

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
  new Date(2000, index, 1).toLocaleString('en-US', { month: 'long' }),
)

const yearOf = (date: string) => Number(date.slice(0, 4))
const monthOf = (date: string) => Number(date.slice(5, 7)) - 1
const toIsoDate = (year: number, month: number, day: number) =>
  `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`

interface Props {
  meetingDates: Set<string>
  selected: string | null
  onSelect: (date: string) => void
  /** Opens on this date's month instead of the current one. */
  initialDate?: string
  allowFreeDays?: boolean
}

/** A month grid with each meeting's date circled. Dates are ISO strings (`YYYY-MM-DD`). */
export function MonthCalendar({ meetingDates, selected, onSelect, initialDate, allowFreeDays = false }: Props) {
  const { dateStyle } = useDateDisplay()
  const now = useToday()
  const [viewYear, setViewYear] = useState(initialDate ? yearOf(initialDate) : now.getFullYear())
  const [viewMonth, setViewMonth] = useState(initialDate ? monthOf(initialDate) : now.getMonth())

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const yearOptions = [
    ...new Set([now.getFullYear(), now.getFullYear() + 1, viewYear, ...[...meetingDates].map(yearOf)]),
  ].sort((a, b) => a - b)

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth())
  }

  return (
    <Stack spacing={2}>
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
            {MONTH_NAMES.map((name, index) => (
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
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.5, justifyItems: 'center' }}>
        {WEEKDAY_LABELS.map((label) => (
          <Typography key={label} variant="caption" color="text.secondary">
            {label}
          </Typography>
        ))}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const date = toIsoDate(viewYear, viewMonth, index + 1)
          const hasMeeting = meetingDates.has(date)
          const isSelected = date === selected
          const enabled = hasMeeting || allowFreeDays
          return (
            <ButtonBase
              key={date}
              disabled={!enabled}
              onClick={() => onSelect(date)}
              aria-label={`${formatMeetingDate(date, dateStyle)}${hasMeeting ? ', has a meeting' : ''}`}
              aria-pressed={isSelected}
              sx={{
                gridColumnStart: index === 0 ? firstWeekday + 1 : undefined,
                width: '100%',
                maxWidth: 36,
                aspectRatio: '1',
                borderRadius: '50%',
                fontSize: '0.875rem',
                border: hasMeeting ? 2 : 0,
                borderColor: 'primary.main',
                bgcolor: isSelected ? 'primary.main' : 'transparent',
                color: isSelected ? 'primary.contrastText' : enabled ? 'text.primary' : 'text.disabled',
                fontWeight: hasMeeting ? 600 : 400,
              }}
            >
              {index + 1}
            </ButtonBase>
          )
        })}
      </Box>
    </Stack>
  )
}
