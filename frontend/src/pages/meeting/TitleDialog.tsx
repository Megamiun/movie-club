import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Stack,
  TextField,
} from '@mui/material'
import { useState } from 'react'
import { ApiError } from '../../api/client'
import type { DisplayTitlePreference, Translation } from '../../api/types'

export interface TitleChoice {
  preference: DisplayTitlePreference
  customTitle?: string
  languageCode?: string
}

/** Picks which title a movie or series shows in this club. Mount it only while it's open. */
export function TitleDialog({
  current,
  translations,
  onSave,
  onClose,
}: {
  current: {
    displayTitlePreference: DisplayTitlePreference
    customTitle: string | null
    displayLanguageCode: string | null
  }
  translations: Translation[]
  onSave: (choice: TitleChoice) => Promise<unknown>
  onClose: () => void
}) {
  const [preference, setPreference] = useState(current.displayTitlePreference)
  const [customTitle, setCustomTitle] = useState(current.customTitle ?? '')
  const [languageCode, setLanguageCode] = useState(current.displayLanguageCode ?? '')
  const [error, setError] = useState<string | null>(null)

  const handleSave = async () => {
    setError(null)
    try {
      await onSave({
        preference,
        customTitle: preference === 'CUSTOM' ? customTitle || undefined : undefined,
        languageCode: preference === 'LANGUAGE' ? languageCode : undefined,
      })
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Title</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error">{error}</Alert>}
        <RadioGroup
          value={preference}
          onChange={(e) => setPreference(e.target.value as DisplayTitlePreference)}
          sx={{ mt: 1 }}
        >
          <FormControlLabel value="ORIGINAL" control={<Radio />} label="Default" />

          <FormControlLabel value="CUSTOM" control={<Radio />} label="Custom" />
          {preference === 'CUSTOM' && (
            <TextField
              label="Custom title"
              size="small"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              fullWidth
              autoFocus
              sx={{ ml: 4, mt: 0.5, mb: 1, width: 'auto' }}
            />
          )}

          <FormControlLabel
            value="LANGUAGE"
            control={<Radio />}
            label="Language"
            disabled={translations.length === 0}
          />
          {preference === 'LANGUAGE' && (
            <Select
              size="small"
              displayEmpty
              value={translations.some((t) => t.languageCode === languageCode) ? languageCode : ''}
              onChange={(e) => setLanguageCode(e.target.value)}
              sx={{ ml: 4, mt: 0.5, mb: 1 }}
            >
              <MenuItem value="" disabled>
                <em>Choose a language</em>
              </MenuItem>
              {translations.map((t) => (
                <MenuItem key={`${t.languageCode}-${t.countryCode}`} value={t.languageCode}>
                  {t.title} ({t.englishName})
                </MenuItem>
              ))}
            </Select>
          )}
        </RadioGroup>
        <Stack sx={{ mt: 1 }}>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={preference === 'LANGUAGE' && !languageCode}
            sx={{ alignSelf: 'flex-start' }}
          >
            Save
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
