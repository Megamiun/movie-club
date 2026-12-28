import { Stack, Typography } from '@mui/material'
import { useOutletContext } from 'react-router-dom'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { PublicVisibilitySection } from './clubSettings/PublicVisibilitySection'
import { MembersSection } from './clubSettings/MembersSection'
import { RatingScalesSection } from './clubSettings/RatingScalesSection'
import { LanguagePreferencesSection } from './clubSettings/LanguagePreferencesSection'

export function ClubSettingsPage() {
  const { club, reload, silentReload } = useOutletContext<ClubOutletContext>()

  return (
    <Stack spacing={4}>
      <Typography variant="h5">Settings</Typography>
      <PublicVisibilitySection club={club} onChange={silentReload} />
      <MembersSection club={club} refresh={reload} refreshColor={silentReload} />
      <RatingScalesSection clubId={club.id} />
      <LanguagePreferencesSection club={club} onChange={silentReload} />
    </Stack>
  )
}
