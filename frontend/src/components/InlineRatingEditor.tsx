import CloseIcon from '@mui/icons-material/Close'
import {
  AppBar,
  Box,
  Button,
  Dialog,
  IconButton,
  MenuItem,
  Popover,
  Select,
  Stack,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material'
import { useState } from 'react'
import { useColorScheme } from '@mui/material/styles'
import type { RatingOption, RatingScale } from '../api/types'
import { useRatingDisplay } from '../settings/useRatingDisplay'
import { strongPastelHex } from '../utils/pastelColor'

/** Quality and sentiment each fill half of the box with their color. Clicking (when [editable]) opens the editors. */
export function InlineRatingEditor({
  scales,
  memberName,
  memberColor,
  qualityOptionId,
  sentimentOptionId,
  editable,
  commentEditable = true,
  onSaveQuality,
  onSaveSentiment,
  initialComment,
  onSaveComment,
  align = 'center',
}: {
  scales: RatingScale[]
  memberName: string
  memberColor?: string | null
  qualityOptionId: string | null
  sentimentOptionId: string | null
  editable: boolean
  /** Comments stay self-only, even though ratings are editable by any club member. */
  commentEditable?: boolean
  onSaveQuality: (optionId: string | null) => void
  onSaveSentiment: (optionId: string | null) => void
  initialComment?: string | null
  onSaveComment?: (comment: string | null) => void | Promise<void>
  align?: 'left' | 'center'
}) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)
  const [comment, setComment] = useState(initialComment ?? '')
  const [savingComment, setSavingComment] = useState(false)
  const { gradientPercent, fillWith } = useRatingDisplay()
  // Full-screen Dialog on narrow portrait phones, where a Popover is too cramped.
  const isNarrowPortrait = useMediaQuery('(max-width: 600px) and (orientation: portrait)')
  const showComment = Boolean(onSaveComment) && commentEditable
  const quality = scales.find((s) => s.type === 'QUALITY')
  const sentiment = scales.find((s) => s.type === 'SENTIMENT')
  const qualityOption = quality?.options.find((o) => o.id === qualityOptionId)
  const sentimentOption = sentiment?.options.find((o) => o.id === sentimentOptionId)

  const bothSet = Boolean(qualityOption && sentimentOption)
  const band = bothSet ? gradientPercent : 0
  const half = (100 - band) / 2

  const contentFor = (option: RatingOption | undefined, scale: RatingScale | undefined) => {
    if (!option || !scale || fillWith === 'none') return ''
    if (fillWith === 'emoji') return option.emoji || option.label.charAt(0)
    return option.label
  }

  // Sized to the widest label the scale can produce, so every cell in a column matches.
  const maxOptionContentLength = (scale: RatingScale | undefined): number => {
    if (!scale || fillWith === 'none') return 0
    if (fillWith === 'emoji') return 2
    return Math.max(...scale.options.map((o) => o.label.length))
  }
  const maxContentLength = Math.max(1, maxOptionContentLength(quality), maxOptionContentLength(sentiment))
  const boxWidth = `calc(${maxContentLength * 2}ch + 20px)`

  const { mode } = useColorScheme()
  const resolvedMode = mode === 'dark' ? 'dark' : 'light'

  const textColorFor = (option: RatingOption | undefined) => {
    if (!option) return undefined
    return strongPastelHex(option.color)
  }

  const memberBorderColor = memberColor
    ? strongPastelHex(memberColor)
    : resolvedMode === 'dark'
      ? 'rgba(255, 255, 255, 0.3)'
      : 'rgba(0, 0, 0, 0.18)'
  // Unrated halves are transparent. The dashed outline keeps the box clickable until both are set.
  const border = bothSet ? 'none' : `1.75px dashed ${memberBorderColor}`
  const tooltip = (
    <Stack spacing={0.5} sx={{ py: 0.25 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.4 }}>
        {memberName}
      </Typography>
      {quality && <TooltipRatingLine label="Quality" option={qualityOption} />}
      {sentiment && <TooltipRatingLine label="Sentiment" option={sentimentOption} />}
    </Stack>
  )

  // Shared between the anchored Popover and the full-screen Dialog -- same controls, different shell.
  const editorContent = (
    <Stack spacing={1}>
      <Stack direction={showComment ? 'row' : 'column'} spacing={1}>
        {quality && (
          <Select
            size="small"
            displayEmpty
            value={qualityOptionId ?? ''}
            onChange={(e) => onSaveQuality(e.target.value || null)}
            fullWidth={showComment}
            renderValue={(value) =>
              value ? <OptionLabel option={quality.options.find((o) => o.id === value)} /> : <em>Quality</em>
            }
          >
            <MenuItem value="">
              <em>Quality</em>
            </MenuItem>
            {[...quality.options]
              .sort((a, b) => a.position - b.position)
              .map((o) => (
                <MenuItem key={o.id} value={o.id}>
                  <OptionLabel option={o} />
                </MenuItem>
              ))}
          </Select>
        )}
        {sentiment && (
          <Select
            size="small"
            displayEmpty
            value={sentimentOptionId ?? ''}
            onChange={(e) => onSaveSentiment(e.target.value || null)}
            fullWidth={showComment}
            renderValue={(value) =>
              value ? <OptionLabel option={sentiment.options.find((o) => o.id === value)} /> : <em>Sentiment</em>
            }
          >
            <MenuItem value="">
              <em>Sentiment</em>
            </MenuItem>
            {[...sentiment.options]
              .sort((a, b) => a.position - b.position)
              .map((o) => (
                <MenuItem key={o.id} value={o.id}>
                  <OptionLabel option={o} />
                </MenuItem>
              ))}
          </Select>
        )}
      </Stack>
      {onSaveComment && commentEditable && (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'stretch' }}>
          <TextField
            size="small"
            label="Comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            multiline
            minRows={2}
            fullWidth
          />
          <Button
            size="small"
            variant="outlined"
            disabled={savingComment}
            onClick={async () => {
              setSavingComment(true)
              try {
                await onSaveComment(comment || null)
              } finally {
                setSavingComment(false)
              }
            }}
          >
            Save comment
          </Button>
        </Stack>
      )}
    </Stack>
  )

  return (
    <>
      <Tooltip title={tooltip} slotProps={{ tooltip: { sx: { fontSize: '0.875rem', p: 1.25, maxWidth: 280 } } }}>
        <Box
          onClick={
            editable
              ? (e) => {
                  // Re-seed on each open so a background poll doesn't overwrite a comment being typed.
                  setComment(initialComment ?? '')
                  setAnchorEl(e.currentTarget)
                }
              : undefined
          }
          sx={{
            position: 'relative',
            width: boxWidth,
            mx: align === 'center' ? 'auto' : 0,
            // Clamp to the viewport so long labels can't cause a horizontal scrollbar.
            maxWidth: '100%',
            height: 20,
            borderRadius: 0.5,
            overflow: 'hidden',
            flexShrink: 0,
            cursor: editable ? 'pointer' : 'default',
            border,
            boxSizing: 'border-box',
            transition: 'transform 0.1s ease-in-out',
            background:
              fillWith === 'emoji'
                ? 'transparent'
                : `linear-gradient(90deg, ${qualityOption?.color ?? 'transparent'} 0%, ${qualityOption?.color ?? 'transparent'} ${half}%, ${sentimentOption?.color ?? 'transparent'} ${100 - half}%, ${sentimentOption?.color ?? 'transparent'} 100%)`,
            '&:hover': editable ? { transform: 'scale(1.08)' } : {},
          }}
        >
          <Box sx={{ position: 'absolute', inset: 0, display: 'flex' }}>
            <Box
              sx={{
                flex: '1 1 0%',
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                whiteSpace: 'nowrap',
                textOverflow: 'ellipsis',
                px: 0.25,
                fontSize: fillWith === 'emoji' ? 16 : 10,
                lineHeight: fillWith === 'emoji' ? 1 : undefined,
                fontWeight: 800,
                color: textColorFor(qualityOption),
              }}
            >
              {contentFor(qualityOption, quality)}
            </Box>
            <Box
              sx={{
                flex: '1 1 0%',
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                whiteSpace: 'nowrap',
                textOverflow: 'ellipsis',
                px: 0.25,
                fontSize: fillWith === 'emoji' ? 16 : 10,
                lineHeight: fillWith === 'emoji' ? 1 : undefined,
                fontWeight: 800,
                color: textColorFor(sentimentOption),
              }}
            >
              {contentFor(sentimentOption, sentiment)}
            </Box>
          </Box>
        </Box>
      </Tooltip>
      {editable &&
        Boolean(anchorEl) &&
        (isNarrowPortrait ? (
          <Dialog fullScreen open onClose={() => setAnchorEl(null)}>
            <AppBar position="relative" color="default" elevation={1}>
              <Toolbar>
                <Typography variant="subtitle1" sx={{ flexGrow: 1, fontWeight: 700 }}>
                  {memberName}
                </Typography>
                <IconButton edge="end" onClick={() => setAnchorEl(null)} title="Close">
                  <CloseIcon />
                </IconButton>
              </Toolbar>
            </AppBar>
            <Box sx={{ p: 2 }}>{editorContent}</Box>
          </Dialog>
        ) : (
          <Popover
            open
            anchorEl={anchorEl}
            onClose={() => setAnchorEl(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          >
            {/* `min()` rather than minWidth+maxWidth -- CSS resolves that conflict in minWidth's favor, which
             * would force this past the viewport edge on a screen narrower than 340px. */}
            <Box sx={{ p: 1.5, width: `min(${showComment ? 340 : 160}px, calc(100vw - 32px))` }}>{editorContent}</Box>
          </Popover>
        ))}
    </>
  )
}

/** One line of the box's tooltip -- a colored dot and label when rated, a muted "Not rated" when not. */
function TooltipRatingLine({ label, option }: { label: string; option: RatingOption | undefined }) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
      {option && <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: option.color, flexShrink: 0 }} />}
      <Typography variant="body2" sx={{ lineHeight: 1.4 }}>
        {label}:{' '}
        {option ? (
          option.label
        ) : (
          <Box component="span" sx={{ opacity: 0.7, fontStyle: 'italic' }}>
            Not rated
          </Box>
        )}
      </Typography>
    </Stack>
  )
}

/** A rating option's label plus its colored dot -- used for both the dropdown items and the closed select's own
 * display, so the picked color is visible without reopening it. */
function OptionLabel({ option }: { option: RatingOption | undefined }) {
  if (!option) return null
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <Box sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: option.color, flexShrink: 0 }} />
      <span>{option.label}</span>
    </Stack>
  )
}
