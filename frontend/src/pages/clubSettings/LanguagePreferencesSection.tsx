import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import DeleteIcon from '@mui/icons-material/Delete'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { clubsApi } from '../../api/clubs'
import { ApiError } from '../../api/client'
import type { ClubDetail } from '../../api/types'
import { ISO_639_1_CODES, isValidLanguageCode, languageName, normalizeLanguageCode } from '../../utils/language'

export function LanguagePreferencesSection({ club, onChange }: { club: ClubDetail; onChange: () => void }) {
  const langKey = `${club.preferredLanguages.join(',')}|${club.ignoredLanguages.join(',')}`
  const [preferred, setPreferred] = useState(club.preferredLanguages)
  const [ignored, setIgnored] = useState(club.ignoredLanguages)
  const [newPreferred, setNewPreferred] = useState('')
  const [newIgnored, setNewIgnored] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [syncedLangKey, setSyncedLangKey] = useState(langKey)
  if (langKey !== syncedLangKey) {
    setSyncedLangKey(langKey)
    setPreferred(club.preferredLanguages)
    setIgnored(club.ignoredLanguages)
  }

  // Functional setState (identity `(c) => c` for whichever list a call doesn't touch), wrapped in flushSync --
  // without it, two rapid actions in the same render could race on a stale list, and the updaters here weren't
  // guaranteed to run before `nextPreferred`/`nextIgnored` were read below, so the API call was firing `[]`/`[]`
  // and silently wiping both lists on every edit.
  const persist = async (
    updatePreferred: (current: string[]) => string[],
    updateIgnored: (current: string[]) => string[],
  ) => {
    let previousPreferred: string[] = []
    let nextPreferred: string[] = []
    let previousIgnored: string[] = []
    let nextIgnored: string[] = []
    flushSync(() => {
      setPreferred((current) => {
        previousPreferred = current
        nextPreferred = updatePreferred(current)
        return nextPreferred
      })
      setIgnored((current) => {
        previousIgnored = current
        nextIgnored = updateIgnored(current)
        return nextIgnored
      })
    })
    setError(null)
    try {
      await clubsApi.updateLanguagePreferences(club.id, nextPreferred, nextIgnored)
      onChange()
    } catch (err) {
      setPreferred(previousPreferred)
      setIgnored(previousIgnored)
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const movePreferred = (index: number, direction: -1 | 1) => {
    persist(
      (current) => {
        const target = index + direction
        if (target < 0 || target >= current.length) return current
        const next = [...current]
        ;[next[index], next[target]] = [next[target], next[index]]
        return next
      },
      (current) => current,
    )
  }

  const addPreferred = (event: FormEvent) => {
    event.preventDefault()
    if (!newPreferred.trim()) return
    if (!isValidLanguageCode(newPreferred)) {
      setError(`"${newPreferred.trim()}" isn't a recognized language code`)
      return
    }
    const code = normalizeLanguageCode(newPreferred)!
    if (preferred.includes(code)) return
    setNewPreferred('')
    persist(
      (current) => (current.includes(code) ? current : [...current, code]),
      (current) => current,
    )
  }

  const removePreferred = (code: string) => {
    persist(
      (current) => current.filter((c) => c !== code),
      (current) => current,
    )
  }

  const addIgnored = (event: FormEvent) => {
    event.preventDefault()
    if (!newIgnored.trim()) return
    if (!isValidLanguageCode(newIgnored)) {
      setError(`"${newIgnored.trim()}" isn't a recognized language code`)
      return
    }
    const code = normalizeLanguageCode(newIgnored)!
    if (ignored.includes(code)) return
    setNewIgnored('')
    persist(
      (current) => current,
      (current) => (current.includes(code) ? current : [...current, code]),
    )
  }

  const removeIgnored = (code: string) => {
    persist(
      (current) => current,
      (current) => current.filter((c) => c !== code),
    )
  }

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        Language preferences
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        ISO 639-1 codes (e.g. "en", "pt"), optionally region-qualified (e.g. "pt-BR" vs "pt-PT"), used to pick a display
        title for movies/series that don't have a custom title or a specific language chosen.
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
        <Paper sx={{ p: 2, flex: 1 }}>
          <Typography variant="subtitle2" gutterBottom>
            Preferred (ranked, most preferred first)
          </Typography>
          <Stack spacing={1} sx={{ mb: 1 }}>
            {preferred.length === 0 && (
              <Typography color="text.secondary" variant="body2">
                None set.
              </Typography>
            )}
            {preferred.map((code, index) => (
              <Stack key={code} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <Tooltip title={languageName(code)}>
                  <Chip label={code} size="small" />
                </Tooltip>
                <Box sx={{ flexGrow: 1 }} />
                <IconButton size="small" onClick={() => movePreferred(index, -1)} disabled={index === 0}>
                  <ArrowUpwardIcon fontSize="small" />
                </IconButton>
                <IconButton
                  size="small"
                  onClick={() => movePreferred(index, 1)}
                  disabled={index === preferred.length - 1}
                >
                  <ArrowDownwardIcon fontSize="small" />
                </IconButton>
                <IconButton size="small" onClick={() => removePreferred(code)}>
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Stack>
            ))}
          </Stack>
          <Box component="form" onSubmit={addPreferred} sx={{ display: 'flex', gap: 1 }}>
            <LanguageCodeAutocomplete value={newPreferred} onChange={setNewPreferred} />
            <Button type="submit" variant="outlined">
              Add
            </Button>
          </Box>
        </Paper>
        <Paper sx={{ p: 2, flex: 1 }}>
          <Typography variant="subtitle2" gutterBottom>
            Ignored (never default to these)
          </Typography>
          <Stack direction="row" spacing={1} sx={{ mb: 1, flexWrap: 'wrap' }}>
            {ignored.length === 0 && (
              <Typography color="text.secondary" variant="body2">
                None set.
              </Typography>
            )}
            {ignored.map((code) => (
              <Tooltip key={code} title={languageName(code)}>
                <Chip label={code} size="small" onDelete={() => removeIgnored(code)} />
              </Tooltip>
            ))}
          </Stack>
          <Box component="form" onSubmit={addIgnored} sx={{ display: 'flex', gap: 1 }}>
            <LanguageCodeAutocomplete value={newIgnored} onChange={setNewIgnored} />
            <Button type="submit" variant="outlined">
              Add
            </Button>
          </Box>
        </Paper>
      </Stack>
    </Box>
  )
}

/** Free-solo language code input, shared by the preferred/ignored add-forms -- suggests from `ISO_639_1_CODES`
 * but doesn't block a region-qualified code (e.g. "pt-BR") that isn't itself a suggestion; validated on submit. */
function LanguageCodeAutocomplete({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Autocomplete
      freeSolo
      size="small"
      sx={{ minWidth: 220 }}
      options={ISO_639_1_CODES}
      filterOptions={(options, state) => {
        const query = state.inputValue.trim().toLowerCase()
        if (!query) return []
        return options
          .filter((code) => code.startsWith(query) || languageName(code).toLowerCase().includes(query))
          .slice(0, 8)
      }}
      renderOption={(props, code) => (
        <li {...props} key={code}>
          {code} — {languageName(code)}
        </li>
      )}
      inputValue={value}
      onInputChange={(_, newValue) => onChange(newValue)}
      renderInput={(params) => <TextField {...params} label="Language code" />}
    />
  )
}
