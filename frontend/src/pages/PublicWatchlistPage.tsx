import { Box, Stack, Typography } from '@mui/material'
import { useOutletContext } from 'react-router-dom'
import { publicApi } from '../api/public'
import type { PublicMember, WatchlistEntry } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { PublicMemberBadge } from '../components/PublicMemberBadge'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'
import { resolveTitle, type LanguagePreferences } from '../utils/title'

const CARD_WIDTH = 150

/** Read-only counterpart to `WatchlistPage` -- one section per member the backend already decided to surface
 * (`PublicClubService.listPublicWatchlist` only includes members with `watchlistPublic = true`, so there's
 * nothing left to filter here), no add/delete/drag. */
export function PublicWatchlistPage() {
  const { club } = useOutletContext<PublicClubOutletContext>()
  const { data: bundle, loading, error, silentReload } = useAsync(() => publicApi.getWatchlist(club.id), [club.id])
  useSmartPolling(silentReload, 7500)

  return (
    <Box>
      <Typography variant="h5" gutterBottom>
        Watchlist
      </Typography>
      <AsyncState loading={loading} error={error}>
        {(bundle?.members.length ?? 0) === 0 ? (
          <Typography color="text.secondary">Nothing public here yet.</Typography>
        ) : (
          <Stack spacing={4}>
            {bundle!.members.map((member) => (
              <PublicWatchlistSection
                key={member.id}
                member={member}
                entries={bundle!.entries.filter((e) => e.memberId === member.id).sort((a, b) => a.position - b.position)}
                languagePrefs={club}
              />
            ))}
          </Stack>
        )}
      </AsyncState>
    </Box>
  )
}

function PublicWatchlistSection({
  member,
  entries,
  languagePrefs,
}: {
  member: PublicMember
  entries: WatchlistEntry[]
  languagePrefs: LanguagePreferences
}) {
  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
        <PublicMemberBadge member={member} size={28} />
        <Typography variant="h6">{member.name}</Typography>
      </Stack>
      {entries.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Nothing here yet.
        </Typography>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${CARD_WIDTH}px, 1fr))`, gap: 1.5 }}>
          {entries.map((entry) => (
            <Box key={entry.id}>
              {entry.posterUrl ? (
                <Box component="img" src={entry.posterUrl} alt="" sx={{ width: '100%', aspectRatio: '2 / 3', objectFit: 'cover', borderRadius: 1 }} />
              ) : (
                <Box sx={{ width: '100%', aspectRatio: '2 / 3', borderRadius: 1, bgcolor: 'action.hover' }} />
              )}
              <Typography variant="body2" sx={{ mt: 0.5, lineHeight: 1.2 }}>
                {resolveTitle(
                  {
                    originalTitle: entry.title,
                    originalLanguage: entry.originalLanguage,
                    translations: entry.translations,
                    customTitle: null,
                    displayTitlePreference: 'ORIGINAL',
                    displayLanguageCode: null,
                  },
                  languagePrefs,
                )}
              </Typography>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}
