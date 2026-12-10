import { Box, List, ListItem, ListItemButton, ListItemText, Stack, Typography } from '@mui/material'
import { Link as RouterLink, useOutletContext } from 'react-router-dom'
import { publicApi } from '../api/public'
import { AsyncState } from '../components/AsyncState'
import { ImdbLink } from '../components/ImdbLink'
import { PublicMemberBadge } from '../components/PublicMemberBadge'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'
import { resolveTitle } from '../utils/title'

/** Read-only counterpart to `SeriesListPage` -- no add form. */
export function PublicSeriesListPage() {
  const { club } = useOutletContext<PublicClubOutletContext>()
  const { data: bundle, loading, error, silentReload } = useAsync(() => publicApi.getSeries(club.id), [club.id])
  useSmartPolling(silentReload, 7500)

  const membersById = new Map((bundle?.members ?? []).map((m) => [m.id, m]))

  return (
    <Box>
      <Typography variant="h5" gutterBottom>
        Series
      </Typography>
      <AsyncState loading={loading} error={error}>
        {(bundle?.series.length ?? 0) === 0 ? (
          <Typography color="text.secondary">No series followed yet.</Typography>
        ) : (
          <List>
            {bundle!.series.map((s) => (
              <ListItem key={s.id} divider disablePadding secondaryAction={<ImdbLink imdbId={s.imdbId} />}>
                <ListItemButton component={RouterLink} to={`/public/${club.id}/series/${s.id}`}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mr: 1 }}>
                    <PublicMemberBadge member={membersById.get(s.chosenById)} />
                    <ListItemText
                      primary={resolveTitle(s, club)}
                      secondary={[s.year, s.creator].filter(Boolean).join(' · ')}
                    />
                  </Stack>
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        )}
      </AsyncState>
    </Box>
  )
}
