import ArrowBackIosNewIcon from '@mui/icons-material/ArrowBackIosNew'
import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos'
import { Box, Button, Typography } from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import type { Meeting } from '../../api/types'
import { useDateDisplay } from '../../settings/useDateDisplay'
import { formatMeetingDate, formatMeetingDay } from '../../utils/date'

function MeetingButton({ meeting, side }: { meeting: Meeting; side: 'previous' | 'next' }) {
  const { dateStyle } = useDateDisplay()
  const isPrevious = side === 'previous'
  const fullDate = formatMeetingDate(meeting.date, dateStyle)
  return (
    <Button
      component={RouterLink}
      to={`/meetings/${meeting.id}`}
      size="small"
      color="inherit"
      aria-label={`${isPrevious ? 'Previous' : 'Next'} meeting, ${fullDate}`}
      startIcon={isPrevious ? <ArrowBackIosNewIcon /> : undefined}
      endIcon={isPrevious ? undefined : <ArrowForwardIosIcon />}
      sx={{
        gridColumn: isPrevious ? 1 : 3,
        justifySelf: isPrevious ? 'start' : 'end',
        minWidth: 0,
        px: 0.5,
        py: 1,
        color: 'text.secondary',
        textTransform: 'none',
        whiteSpace: 'nowrap',
        '& .MuiButton-icon': { mx: 0.25 },
        '& .MuiButton-icon > svg': { fontSize: 14 },
      }}
    >
      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
        {fullDate}
      </Box>
      <Box component="span" sx={{ display: { sm: 'none' } }}>
        {formatMeetingDay(meeting.date, dateStyle)}
      </Box>
    </Button>
  )
}

interface Props {
  date: string
  previous: Meeting | null
  next: Meeting | null
}

/** The sides keep a fixed place whatever the dates' widths, so stepping repeatedly never moves the button. */
export function MeetingNavigation({ date, previous, next }: Props) {
  const { dateStyle } = useDateDisplay()
  return (
    <Box
      component="nav"
      aria-label="Meetings"
      sx={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', columnGap: 0.5 }}
    >
      {previous && <MeetingButton meeting={previous} side="previous" />}
      <Typography
        variant="h4"
        component="h1"
        noWrap
        sx={{ gridColumn: 2, gridRow: 1, fontSize: { xs: '1.5rem', sm: '2.125rem' } }}
      >
        {formatMeetingDate(date, dateStyle)}
      </Typography>
      {next && <MeetingButton meeting={next} side="next" />}
    </Box>
  )
}
