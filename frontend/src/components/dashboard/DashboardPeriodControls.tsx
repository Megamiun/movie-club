import {
  FormControlLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import type { ClubMember } from '../../api/types'
import type { DashboardPeriod, DashboardPeriodMode } from '../../hooks/useDashboardPeriod'
import { useToday } from '../../hooks/useToday'

const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  value: i + 1,
  label: new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'long' }),
}))

const MODES: { value: DashboardPeriodMode; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'month-range', label: 'Months' },
  { value: 'year-range', label: 'Years' },
]

interface Props {
  period: DashboardPeriod
  availableYears: number[]
  includeUnrated: boolean
  onIncludeUnratedChange: (includeUnrated: boolean) => void
  members: ClubMember[]
  memberId: string | null
  onMemberChange: (memberId: string | null) => void
}

function YearSelect({ value, onChange, years }: { value: number; onChange: (year: number) => void; years: number[] }) {
  const options = years.includes(value) ? years : [value, ...years]
  return (
    <Select size="small" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {options.map((year) => (
        <MenuItem key={year} value={year}>
          {year}
        </MenuItem>
      ))}
    </Select>
  )
}

function MonthSelect({ value, onChange }: { value: number; onChange: (month: number) => void }) {
  return (
    <Select size="small" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {MONTHS.map((month) => (
        <MenuItem key={month.value} value={month.value}>
          {month.label}
        </MenuItem>
      ))}
    </Select>
  )
}

export function DashboardPeriodControls({
  period,
  availableYears,
  includeUnrated,
  onIncludeUnratedChange,
  members,
  memberId,
  onMemberChange,
}: Props) {
  const today = useToday()
  const years = availableYears.length > 0 ? availableYears : [today.getFullYear()]

  return (
    <Stack
      direction="row"
      spacing={2}
      sx={{
        alignItems: 'center',
        flexWrap: 'wrap',
        position: 'sticky',
        top: 48,
        zIndex: 1,
        bgcolor: 'background.default',
        pb: 3,
      }}
    >
      <ToggleButtonGroup
        size="small"
        exclusive
        value={period.mode}
        onChange={(_, value: DashboardPeriodMode | null) => value && period.setMode(value)}
      >
        {MODES.map((modeOption) => (
          <ToggleButton key={modeOption.value} value={modeOption.value}>
            {modeOption.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      {period.mode === 'month' && (
        <Stack direction="row" spacing={1}>
          <MonthSelect value={period.month} onChange={(value) => period.setValue('month', value)} />
          <YearSelect value={period.year} onChange={(value) => period.setValue('year', value)} years={years} />
        </Stack>
      )}

      {period.mode === 'year' && (
        <YearSelect value={period.year} onChange={(value) => period.setValue('year', value)} years={years} />
      )}

      {period.mode === 'month-range' && (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <MonthSelect value={period.fromMonth} onChange={(value) => period.setValue('fromMonth', value)} />
          <YearSelect
            value={period.fromMonthYear}
            onChange={(value) => period.setValue('fromMonthYear', value)}
            years={years}
          />
          <Typography variant="body2">to</Typography>
          <MonthSelect value={period.toMonth} onChange={(value) => period.setValue('toMonth', value)} />
          <YearSelect
            value={period.toMonthYear}
            onChange={(value) => period.setValue('toMonthYear', value)}
            years={years}
          />
        </Stack>
      )}

      {period.mode === 'year-range' && (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <YearSelect value={period.fromYear} onChange={(value) => period.setValue('fromYear', value)} years={years} />
          <Typography variant="body2">to</Typography>
          <YearSelect value={period.toYear} onChange={(value) => period.setValue('toYear', value)} years={years} />
        </Stack>
      )}

      <Typography variant="body2" color="text.secondary">
        {period.label}
      </Typography>

      <Select size="small" value={memberId ?? ''} onChange={(e) => onMemberChange(e.target.value || null)} displayEmpty>
        <MenuItem value="">Club</MenuItem>
        {members.map((member) => (
          <MenuItem key={member.memberId} value={member.memberId}>
            {member.name}
          </MenuItem>
        ))}
      </Select>

      <FormControlLabel
        control={
          <Switch size="small" checked={includeUnrated} onChange={(_, checked) => onIncludeUnratedChange(checked)} />
        }
        label="Include unrated & planned"
      />
    </Stack>
  )
}
