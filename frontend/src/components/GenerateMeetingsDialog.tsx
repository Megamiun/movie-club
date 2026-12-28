import DeleteIcon from '@mui/icons-material/Delete'
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import { useEffect, useState } from 'react'
import { ApiError } from '../api/client'
import { meetingsApi, type GenerateMeetingsBody } from '../api/meetings'
import type { ClubMember, ExistingMeeting } from '../api/types'
import { useDateDisplay } from '../settings/DateDisplayContext'
import { formatMeetingDate } from '../utils/date'
import { MemberBadge } from './MemberBadge'

type Mode = 'YEAR' | 'PERIOD' | 'SINGLE'

type DraftMeeting = { key: string; date: string; assignedMemberId: string }

type PreviewRow = {
  key: string
  date: string
  assignedMemberId: string | null
  placement: 'NEW' | ExistingMeeting['placement']
}

type ChipStyle = {
  label: string
  color?: 'success' | 'error'
  variant: 'outlined'
  sx?: { borderColor: string; color: string }
  tooltip?: string
}

const WEEKDAYS: { value: string; label: string }[] = [
  { value: 'MONDAY', label: 'Monday' },
  { value: 'TUESDAY', label: 'Tuesday' },
  { value: 'WEDNESDAY', label: 'Wednesday' },
  { value: 'THURSDAY', label: 'Thursday' },
  { value: 'FRIDAY', label: 'Friday' },
  { value: 'SATURDAY', label: 'Saturday' },
  { value: 'SUNDAY', label: 'Sunday' },
]
const WEEKDAY_NAMES = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
const DAYS_OF_MONTH = Array.from({ length: 28 }, (_, i) => i + 1)
const PREVIEW_DELAY_MS = 300

const PLACEMENT_CHIP: Record<PreviewRow['placement'], ChipStyle> = {
  NEW: { label: 'New', color: 'success', variant: 'outlined' },
  SKIPPED: {
    label: 'Kept',
    variant: 'outlined',
    sx: { borderColor: '#e0b400', color: '#8a6d00' },
    tooltip:
      'This date already has a meeting, so the schedule keeps it unchanged and no new meeting is created for it.',
  },
  WITHIN: { label: 'Existing', variant: 'outlined' },
  BEFORE: { label: 'Before', variant: 'outlined' },
  AFTER: { label: 'After', variant: 'outlined' },
}
const CLASH_CHIP: ChipStyle = { label: 'Clash', color: 'error', variant: 'outlined' }

const MUTED_ROW_SX = { bgcolor: 'action.hover', color: 'text.secondary' }

function draftProblem(drafts: DraftMeeting[], existing: ExistingMeeting[]): string | null {
  const dates = drafts.map((m) => m.date)
  if (dates.some((date) => date === '')) return 'Every new meeting needs a date'
  if (new Set(dates).size !== dates.length) return 'Two new meetings share a date'
  if (dates.some((date) => existing.some((e) => e.date === date))) return 'A new meeting lands on an existing one'
  return null
}

function rowSx(row: PreviewRow) {
  return row.placement === 'NEW' ? undefined : MUTED_ROW_SX
}

function ChipWithTooltip({ style }: { style: ChipStyle }) {
  const chip = <Chip size="small" label={style.label} color={style.color} variant={style.variant} sx={style.sx} />
  return style.tooltip ? <Tooltip title={style.tooltip}>{chip}</Tooltip> : chip
}

function chipFor(row: PreviewRow, taken: Set<string>): ChipStyle {
  return row.placement === 'NEW' && taken.has(row.date) ? CLASH_CHIP : PLACEMENT_CHIP[row.placement]
}

export function GenerateMeetingsDialog({
  clubId,
  members,
  onClose,
  onCreated,
}: {
  clubId: string
  members: ClubMember[]
  onClose: () => void
  onCreated: (year: number) => void
}) {
  const { dateStyle } = useDateDisplay()
  const [nextYear] = useState(() => new Date().getFullYear() + 1)
  const [mode, setMode] = useState<Mode>('SINGLE')
  const [year, setYear] = useState(nextYear)
  const [from, setFrom] = useState(`${nextYear}-01-01`)
  const [to, setTo] = useState(`${nextYear}-12-31`)
  const [singleDate, setSingleDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [frequency, setFrequency] = useState<'WEEKLY' | 'MONTHLY'>('WEEKLY')
  const [dayOfWeek, setDayOfWeek] = useState('MONDAY')
  const [dayOfMonth, setDayOfMonth] = useState(1)
  const [previewKey, setPreviewKey] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<DraftMeeting[]>([])
  const [existing, setExisting] = useState<ExistingMeeting[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const period =
    mode === 'YEAR'
      ? { from: `${year}-01-01`, to: `${year}-12-31` }
      : mode === 'PERIOD'
        ? { from, to }
        : { from: singleDate, to: singleDate }
  const singleWeekday = WEEKDAY_NAMES[new Date(`${singleDate}T12:00:00`).getDay()]

  const buildBody = (): GenerateMeetingsBody =>
    mode === 'SINGLE'
      ? { ...period, frequency: 'WEEKLY', dayOfWeek: singleWeekday }
      : {
          ...period,
          frequency,
          dayOfWeek: frequency === 'WEEKLY' ? dayOfWeek : undefined,
          dayOfMonth: frequency === 'MONTHLY' ? dayOfMonth : undefined,
        }

  const currentKey = JSON.stringify(buildBody())
  const canPreview = !(mode === 'SINGLE' && singleDate === '')

  useEffect(() => {
    if (!canPreview) return
    let active = true
    const timer = setTimeout(async () => {
      setError(null)
      setBusy(true)
      try {
        const plan = await meetingsApi.generate(clubId, JSON.parse(currentKey) as GenerateMeetingsBody)
        if (!active) return
        setDrafts(
          plan.meetings.map((m, i) => ({ key: `new-${i}`, date: m.date, assignedMemberId: m.assignedMemberId })),
        )
        setExisting(plan.existing)
        setPreviewKey(currentKey)
      } catch (err) {
        if (active) setError(err instanceof ApiError ? err.message : 'Something went wrong')
      } finally {
        if (active) setBusy(false)
      }
    }, PREVIEW_DELAY_MS)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [clubId, currentKey, canPreview])

  const updateDraft = (key: string, patch: Partial<Omit<DraftMeeting, 'key'>>) =>
    setDrafts((current) => current.map((m) => (m.key === key ? { ...m, ...patch } : m)))

  const removeDraft = (key: string) => setDrafts((current) => current.filter((m) => m.key !== key))

  const runCreate = async () => {
    setError(null)
    setBusy(true)
    try {
      const earliest = drafts.map((m) => m.date).sort()[0]
      await meetingsApi.createBatch(
        clubId,
        drafts.map(({ date, assignedMemberId }) => ({ date, assignedMemberId })),
      )
      onCreated(Number(earliest?.slice(0, 4)))
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  const showPreview = previewKey !== null
  const upToDate = showPreview && previewKey === currentKey
  const rows: PreviewRow[] = [
    ...drafts.map((m) => ({
      key: m.key,
      date: m.date,
      assignedMemberId: m.assignedMemberId,
      placement: 'NEW' as const,
    })),
    ...existing.map((e) => ({
      key: `existing-${e.placement}-${e.date}`,
      date: e.date,
      assignedMemberId: e.assignedMemberId,
      placement: e.placement,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date))
  const newCount = drafts.length
  const keptCount = existing.filter((e) => e.placement === 'SKIPPED').length
  const existingDates = new Set(existing.map((e) => e.date))
  const problem = draftProblem(drafts, existing)
  const canCreate = upToDate && !busy && newCount > 0 && problem === null

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Generate meetings</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ mt: 0.5 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
            <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_, v: Mode | null) => v && setMode(v)}>
              <ToggleButton value="SINGLE">Single date</ToggleButton>
              <ToggleButton value="YEAR">Year</ToggleButton>
              <ToggleButton value="PERIOD">Period</ToggleButton>
            </ToggleButtonGroup>
            {mode === 'YEAR' && (
              <TextField
                label="Year"
                type="number"
                size="small"
                sx={{ width: 110 }}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              />
            )}
            {mode === 'PERIOD' && (
              <>
                <TextField
                  label="From"
                  type="date"
                  size="small"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                <TextField
                  label="To"
                  type="date"
                  size="small"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </>
            )}
            {mode === 'SINGLE' && (
              <TextField
                label="Date"
                type="date"
                size="small"
                value={singleDate}
                onChange={(e) => setSingleDate(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            )}
          </Stack>
          {mode !== 'SINGLE' && (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={frequency}
                onChange={(_, v: 'WEEKLY' | 'MONTHLY' | null) => v && setFrequency(v)}
              >
                <ToggleButton value="WEEKLY">Weekly</ToggleButton>
                <ToggleButton value="MONTHLY">Monthly</ToggleButton>
              </ToggleButtonGroup>
              {frequency === 'WEEKLY' ? (
                <TextField
                  select
                  label="Day"
                  size="small"
                  sx={{ width: 150 }}
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value)}
                >
                  {WEEKDAYS.map((day) => (
                    <MenuItem key={day.value} value={day.value}>
                      {day.label}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                <TextField
                  select
                  label="Day of month"
                  size="small"
                  sx={{ width: 130 }}
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(Number(e.target.value))}
                >
                  {DAYS_OF_MONTH.map((day) => (
                    <MenuItem key={day} value={day}>
                      {day}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            </Stack>
          )}

          {showPreview && (
            <>
              <Divider />
              {problem && <Alert severity="error">{problem}</Alert>}
              <Typography variant="body2" color="text.secondary">
                {newCount} new, {keptCount} kept as is
              </Typography>
              <Box sx={{ maxHeight: 320, overflowY: 'auto' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Date</TableCell>
                      <TableCell>Assigned to</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.key} sx={rowSx(row)}>
                        <TableCell>
                          {row.placement === 'NEW' ? (
                            <Box
                              sx={{ position: 'relative', display: 'inline-block', minWidth: 110, cursor: 'pointer' }}
                            >
                              <Typography variant="body2">
                                {row.date === '' ? 'Pick a date' : formatMeetingDate(row.date, dateStyle)}
                              </Typography>
                              <Box
                                component="input"
                                type="date"
                                aria-label="Meeting date"
                                value={row.date}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                  updateDraft(row.key, { date: e.target.value })
                                }
                                sx={{ position: 'absolute', inset: 0, width: '100%', opacity: 0, cursor: 'pointer' }}
                              />
                            </Box>
                          ) : (
                            formatMeetingDate(row.date, dateStyle)
                          )}
                        </TableCell>
                        <TableCell>
                          {row.placement === 'NEW' ? (
                            <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
                              {members.map((member) => {
                                const selected = member.memberId === row.assignedMemberId
                                return (
                                  <Box
                                    key={member.memberId}
                                    component="button"
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => updateDraft(row.key, { assignedMemberId: member.memberId })}
                                    sx={{
                                      p: 0,
                                      border: 0,
                                      bgcolor: 'transparent',
                                      cursor: 'pointer',
                                      opacity: selected ? 1 : 0.35,
                                      transition: 'opacity 0.15s',
                                    }}
                                  >
                                    <MemberBadge member={member} size={24} />
                                  </Box>
                                )
                              })}
                            </Stack>
                          ) : row.assignedMemberId ? (
                            <MemberBadge member={members.find((m) => m.memberId === row.assignedMemberId)} size={24} />
                          ) : (
                            <Typography variant="body2" color="text.disabled" sx={{ fontStyle: 'italic' }}>
                              Unassigned
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                            <ChipWithTooltip style={chipFor(row, existingDates)} />
                            {row.placement === 'NEW' && (
                              <IconButton size="small" title="Remove" onClick={() => removeDraft(row.key)}>
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            )}
                          </Stack>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={runCreate} disabled={!canCreate}>
          Create {newCount} meeting{newCount === 1 ? '' : 's'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
