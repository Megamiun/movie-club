import CloseIcon from '@mui/icons-material/Close'
import { Box, Dialog, IconButton, Popover, Stack, TextField, Typography, useMediaQuery } from '@mui/material'
import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { EMOJI_GROUPS } from '../utils/emojiList'

interface VisualBox {
  top: number
  left: number
  width: number
  height: number
}

function readVisualViewport(): VisualBox {
  const vv = window.visualViewport
  if (!vv) return { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight }
  return { top: vv.offsetTop, left: vv.offsetLeft, width: vv.width, height: vv.height }
}

/** The part of the page the phone actually shows. The layout viewport can be wider than the screen when the page
 * overflows, which would push a full-screen dialog's right edge (and its close button) off screen. Follows the
 * visual viewport too, so the dialog shrinks above the keyboard. */
function useVisualViewportBox(enabled: boolean) {
  const [box, setBox] = useState(readVisualViewport)
  useEffect(() => {
    const vv = window.visualViewport
    if (!enabled || !vv) return
    const update = () => setBox(readVisualViewport())
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [enabled])
  return box
}

/** Every word typed must appear in the emoji's keywords, so "red heart" narrows to ❤️ and not every heart. */
function matches(keywords: string, query: string) {
  return query.split(/\s+/).every((word) => keywords.includes(word))
}

/**
 * A one-emoji button that opens a grid of every emoji, with a search box that filters it by name and keyword. An
 * empty value shows a faded placeholder. On narrow screens the grid is a full-screen dialog, so the phone keyboard
 * sits under the search box and the grid scrolls above it.
 */
export function EmojiPickerField({
  value,
  onChange,
  onCommit,
}: {
  value: string
  onChange: (emoji: string) => void
  onCommit?: (emoji: string) => void
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [query, setQuery] = useState('')
  const narrow = useMediaQuery('(max-width: 600px)', { noSsr: true })
  const box = useVisualViewportBox(anchor !== null && narrow)

  const visibleGroups = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return EMOJI_GROUPS
    return EMOJI_GROUPS.map((group) => ({
      name: group.name,
      emojis: group.emojis.filter(([emoji, keywords]) => emoji === normalized || matches(keywords, normalized)),
    })).filter((group) => group.emojis.length > 0)
  }, [query])

  const close = () => {
    setAnchor(null)
    setQuery('')
  }

  const pick = (emoji: string) => {
    onChange(emoji)
    onCommit?.(emoji)
    close()
  }

  const picker = (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1, p: 1.5 }}>
      <Stack direction="row" spacing={1} sx={{ mb: 1, flexShrink: 0, alignItems: 'center' }}>
        <TextField
          autoFocus
          fullWidth
          size="small"
          placeholder="Search emoji"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <IconButton onClick={close} aria-label="Close emoji picker">
          <CloseIcon />
        </IconButton>
      </Stack>
      <Box sx={{ overflowY: 'auto', minHeight: 0, flex: 1 }}>
        {!query.trim() && (
          <Box
            component="button"
            type="button"
            onClick={() => pick('')}
            sx={{
              mb: 1,
              px: 1,
              height: 36,
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
              bgcolor: 'transparent',
              color: 'text.secondary',
              cursor: 'pointer',
              '&:hover': { bgcolor: 'action.hover' },
            }}
          >
            No emoji
          </Box>
        )}
        {visibleGroups.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            No emoji match "{query.trim()}"
          </Typography>
        )}
        {visibleGroups.map((group) => (
          <Box key={group.name} sx={{ mb: 1 }}>
            <Typography variant="caption" color="text.secondary">
              {group.name}
            </Typography>
            <Box
              sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(36px, 1fr))', gap: 0.5, mt: 0.5 }}
            >
              {group.emojis.map(([emoji]) => (
                <Box
                  key={emoji}
                  component="button"
                  type="button"
                  onClick={() => pick(emoji)}
                  sx={{
                    width: 36,
                    height: 36,
                    p: 0,
                    border: 0,
                    borderRadius: 1,
                    bgcolor: 'transparent',
                    fontSize: 22,
                    cursor: 'pointer',
                    '&:hover': { bgcolor: 'action.hover' },
                  }}
                >
                  {emoji}
                </Box>
              ))}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  )

  const overlay = narrow ? (
    <Dialog
      fullScreen
      open={anchor !== null}
      onClose={close}
      slotProps={{
        paper: {
          sx: {
            position: 'fixed',
            top: box.top,
            left: box.left,
            width: box.width,
            height: box.height,
            m: 0,
            maxWidth: 'none',
            maxHeight: 'none',
            display: 'flex',
            flexDirection: 'column',
          },
        },
      }}
    >
      {picker}
    </Dialog>
  ) : (
    <Popover
      open={anchor !== null}
      anchorEl={anchor}
      onClose={close}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      slotProps={{ paper: { sx: { width: 8 * 36 + 24, height: 400, display: 'flex', flexDirection: 'column' } } }}
    >
      {picker}
    </Popover>
  )

  return (
    <>
      <Box
        component="button"
        type="button"
        aria-label="Choose emoji"
        onClick={(event: MouseEvent<HTMLButtonElement>) => setAnchor(event.currentTarget)}
        sx={{
          width: 36,
          height: 36,
          p: 0,
          flexShrink: 0,
          border: 1,
          borderStyle: value ? 'solid' : 'dashed',
          borderColor: value ? 'transparent' : 'divider',
          borderRadius: 1,
          bgcolor: 'transparent',
          fontSize: 22,
          lineHeight: 1,
          cursor: 'pointer',
          opacity: value ? 1 : 0.4,
          '&:hover': { bgcolor: 'action.hover' },
        }}
      >
        {value || '🙂'}
      </Box>
      {overlay}
    </>
  )
}
