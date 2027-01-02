import { Autocomplete, Avatar, Box, Stack, TextField, Typography } from '@mui/material'
import { useEffect, useState } from 'react'
import type { TmdbSearchResult, TmdbSuggestion } from '../api/types'

const MIN_QUERY_LENGTH = 2

export function TmdbSearchAutocomplete({
  search,
  suggestions = [],
  value,
  onChange,
  label = 'Search by title',
}: {
  search: (query: string) => Promise<TmdbSearchResult[]>
  /** Offered until there's enough text to search for. */
  suggestions?: TmdbSuggestion[]
  value: TmdbSearchResult | null
  onChange: (item: TmdbSearchResult | null) => void
  label?: string
}) {
  const [inputValue, setInputValue] = useState('')
  const [options, setOptions] = useState<TmdbSearchResult[]>([])

  useEffect(() => {
    if (inputValue.trim().length < MIN_QUERY_LENGTH) return
    let active = true
    const timeout = setTimeout(() => {
      search(inputValue.trim()).then((results) => {
        if (active) setOptions(results)
      })
    }, 300)
    return () => {
      active = false
      clearTimeout(timeout)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputValue])

  const isSuggesting = inputValue.trim().length < MIN_QUERY_LENGTH

  return (
    <Autocomplete<TmdbSearchResult | TmdbSuggestion>
      size="small"
      options={isSuggesting ? suggestions : options}
      groupBy={isSuggesting ? (item) => ('group' in item ? item.group : '') : undefined}
      filterOptions={(x) => x}
      getOptionLabel={(item) => `${item.title}${item.year ? ` (${item.year})` : ''}`}
      isOptionEqualToValue={(a, b) => a.tmdbId === b.tmdbId}
      value={value}
      onChange={(_, option) => onChange(option)}
      inputValue={inputValue}
      onInputChange={(_, newValue) => setInputValue(newValue)}
      noOptionsText={isSuggesting ? 'Type to search' : 'No results found'}
      renderOption={({ key: _key, ...props }, option) => {
        const credit = option.director ?? option.creator
        return (
          <li key={option.tmdbId} {...props}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', width: '100%', minWidth: 0, py: 0.5 }}>
              <Avatar variant="rounded" src={option.posterUrl ?? undefined} alt="" sx={{ width: 48, height: 72 }} />
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography noWrap>{option.title}</Typography>
                {option.year !== null && (
                  <Typography variant="caption" color="text.secondary" component="div">
                    {option.year}
                  </Typography>
                )}
                {credit && (
                  <Typography variant="caption" color="text.secondary" component="div" noWrap>
                    {credit}
                  </Typography>
                )}
              </Box>
              {option.originalTitle !== option.title && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  noWrap
                  sx={{ maxWidth: '40%', textAlign: 'right' }}
                >
                  {option.originalTitle}
                </Typography>
              )}
            </Stack>
          </li>
        )
      }}
      renderInput={(params) => <TextField {...params} label={label} />}
      sx={{ minWidth: 'min(280px, 100%)' }}
    />
  )
}
