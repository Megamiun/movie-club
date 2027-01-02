import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { Alert, Box, Collapse, Stack, Typography } from '@mui/material'
import { useState, type ReactNode } from 'react'
import type { ClubMember } from '../../api/types'
import { CountryFlags } from '../../components/CountryFlags'
import { MemberBadge } from '../../components/MemberBadge'
import { useContainerWidth } from '../../hooks/useContainerWidth'

const COLLAPSED_POSTER_WIDTH = 64
const EXPANDED_POSTER_WIDTH = 350
// Below this next to the full-size poster, the poster shrinks instead of squeezing the info.
const MIN_INFO_WIDTH = 220
const MIN_CHILDREN_WIDTH = 320
const COLUMN_GAP = 16

interface PickCardProps {
  title: string
  posterUrl: string | null
  countries: string[] | null
  chooser: ClubMember | undefined
  error: string | null
  /** Icon buttons, shown while expanded. */
  actions: ReactNode
  summary: ReactNode
  details: ReactNode
  /** Shown under the title whether or not the card is expanded. */
  link?: ReactNode
  /** Always shown: next to the poster when there's room, otherwise under it. */
  children?: (startsExpanded: boolean) => ReactNode
}

/** A movie or a series in a meeting: a small poster with a summary, which grows into the full poster with details. */
export function PickCard({
  title,
  posterUrl,
  countries,
  chooser,
  error,
  actions,
  summary,
  details,
  link,
  children,
}: PickCardProps) {
  const [ref, width] = useContainerWidth<HTMLDivElement>()
  const startsExpanded = width >= 2 * EXPANDED_POSTER_WIDTH
  const [expanded, setExpanded] = useState(startsExpanded)
  const [startedExpanded, setStartedExpanded] = useState(startsExpanded)
  if (startsExpanded !== startedExpanded) {
    setStartedExpanded(startsExpanded)
    if (startsExpanded) setExpanded(true)
  }

  const fitsFullPoster = width === 0 || width >= EXPANDED_POSTER_WIDTH + MIN_INFO_WIDTH + COLUMN_GAP
  const expandedPosterWidth = fitsFullPoster ? EXPANDED_POSTER_WIDTH : Math.max(104, Math.round(width / 3))
  const posterWidth = expanded ? expandedPosterWidth : COLLAPSED_POSTER_WIDTH
  const childrenBesidePoster = width - posterWidth - COLUMN_GAP >= MIN_CHILDREN_WIDTH
  const toggle = () => setExpanded((prev) => !prev)

  return (
    <Box sx={{ pb: 1.5, borderBottom: '1px solid', borderColor: 'divider', '&:last-of-type': { borderBottom: 0 } }}>
      {error && (
        <Alert severity="error" sx={{ mb: 1 }}>
          {error}
        </Alert>
      )}

      {/* Above the poster, so they don't compete with the poster and text for space. */}
      <Collapse in={expanded}>
        {actions && (
          <Stack direction="row" spacing={0.5} sx={{ mb: 1, flexWrap: 'wrap' }}>
            {actions}
          </Stack>
        )}
      </Collapse>

      <Box
        ref={ref}
        sx={{
          display: 'grid',
          gridTemplateColumns: 'auto minmax(0, 1fr)',
          gridTemplateRows: 'auto 1fr',
          columnGap: `${COLUMN_GAP}px`,
        }}
      >
        <Box
          component={posterUrl ? 'img' : 'div'}
          src={posterUrl ?? undefined}
          alt={posterUrl ? '' : undefined}
          onClick={toggle}
          sx={{
            gridColumn: 1,
            gridRow: childrenBesidePoster ? '1 / 3' : 1,
            alignSelf: 'start',
            width: posterWidth,
            aspectRatio: '2 / 3',
            objectFit: 'cover',
            borderRadius: 1,
            bgcolor: 'action.hover',
            cursor: 'pointer',
            transition: 'width 0.2s ease-in-out',
          }}
        />

        <Stack spacing={0.5} sx={{ gridColumn: 2, gridRow: 1, minWidth: 0 }}>
          <Stack
            direction="row"
            useFlexGap
            spacing={1}
            sx={{ alignItems: 'center', cursor: 'pointer' }}
            onClick={toggle}
          >
            <MemberBadge member={chooser} />
            <Typography sx={{ fontWeight: 500, minWidth: 0, overflowWrap: 'anywhere' }}>{title}</Typography>
            <CountryFlags codes={countries} />
            <ExpandMoreIcon
              fontSize="small"
              color="action"
              sx={{ ml: 'auto', ...(expanded && { transform: 'rotate(180deg)' }), transition: 'transform 0.2s' }}
            />
          </Stack>
          <Collapse in={!expanded}>{summary}</Collapse>
          {link}
          <Collapse in={expanded}>
            <Stack spacing={1.25} sx={{ maxWidth: 500, mt: 1 }}>
              {details}
            </Stack>
          </Collapse>
        </Stack>

        {children && (
          <Box sx={{ gridColumn: childrenBesidePoster ? 2 : '1 / -1', gridRow: 2, maxWidth: 800, mt: 1.5 }}>
            {children(startsExpanded)}
          </Box>
        )}
      </Box>
    </Box>
  )
}
