import { Stack, Typography } from '@mui/material'
import { useNavigate } from 'react-router-dom'
import { CreateClubForm } from '../components/CreateClubForm'

export function NoClubPage() {
  const navigate = useNavigate()
  return (
    <Stack spacing={2} sx={{ maxWidth: 480, mx: 'auto', mt: 6 }}>
      <Typography variant="h5">Create your club</Typography>
      <Typography color="text.secondary">You're not in a club yet. Create one to start scheduling meetings.</Typography>
      <CreateClubForm onCreated={(club) => navigate(`/clubs/${club.id}`, { replace: true })} />
    </Stack>
  )
}
