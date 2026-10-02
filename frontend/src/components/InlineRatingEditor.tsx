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
import type { RatingOption, RatingScale } from '../api/types'
import { useRatingDisplay } from '../settings/RatingDisplayContext'
import { strongPastelHex } from '../utils/pastelColor'

/**
 * Quality and sentiment each get their own half of the box, filled with that rating's own color and (per the
 * user's rating-display settings, see [useRatingDisplay]) its numeric rank, its written label, its label's first
 * letter, or no text at all -- the fill color/gradient is the same regardless, only the label is affected by that
 * setting. `description` (full label) and `initials` (first letter only) are two separate, explicit choices, not
 * a responsive fallback -- `description` used to auto-shrink to a single letter on a small viewport (a full label
 * is too wide for the meetings table's one-column-per-member layout there), but that meant the choice wasn't
 * really the user's: verified live at the time that showing the full label really does only leave room for the
 * first member's column on a 390px phone, yet some readers may still want that trade-off deliberately (a phone
 * held landscape, or just preferring to scroll for the full word) rather than have it decided for them by screen
 * width alone. Clicking (when [editable]) opens a popover with quality/sentiment [Select]s (each saving immediately
 * on change, same as the label boxes) and, when [onSaveComment] is given *and* [commentEditable], a comment
 * [TextField] with its own Save button below them -- unlike the selects, a comment shouldn't fire a request per
 * keystroke, so it only saves on that explicit click. [editable] now covers quality/sentiment for any club
 * member, not just this box's own subject (see `MeetingsPage`/`ReviewsList`, both of which render one box per
 * member and let any viewer correct any member's quality/sentiment pick) -- [commentEditable] is the separate
 * guard that keeps a comment self-only regardless, since it reads as someone's own words rather than shared,
 * correctable data. When both halves are set, `gradientPercent` controls how much of the middle blends between the two
 * colors (0 = hard edge, colors touch directly). A half with no rating shows nothing at all (no color, no
 * placeholder text) -- the fill only ever represents a rating that was actually given. Once at least one rating is
 * given, the fill color(s) alone define the box and its border is dropped entirely; a box with *no* rating at all
 * gets a dashed outline in the member's strong color instead, since it would otherwise be fully invisible and have
 * nothing to click.
 *
 * The color fill (solid halves + blended band) is painted as a single background `linear-gradient` on the outer
 * box, while the two text labels are laid out separately as a plain 50/50 flex split on top -- each label always
 * gets the full half-width to work with this way, including whatever the gradient band ate into the color layer,
 * rather than shrinking as `gradientPercent` grows. Keeping the label width fixed at 50/50 regardless of
 * `gradientPercent` is what fixes a long `description`-mode label (e.g. "Excepcional!") visually overflowing its
 * own narrower solid-color half once a nonzero blend percentage was configured.
 */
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
}: {
  scales: RatingScale[]
  memberName: string
  memberColor?: string | null
  qualityOptionId: string | null
  sentimentOptionId: string | null
  editable: boolean
  /** Gates the comment sub-UI independently of [editable] -- quality/sentiment are now editable by any club
   * member (see MeetingsPage/ReviewsList callers), but a comment reads as someone's own words and stays
   * self-only. Defaults to `true` so single-viewer call sites (SeriesDetailPage/SeasonDetailPage/EpisodeSection's
   * own "my rating" box, which never render anyone else's row in the first place) are unaffected. */
  commentEditable?: boolean
  onSaveQuality: (optionId: string | null) => void
  onSaveSentiment: (optionId: string | null) => void
  /** Starting value for the popover's comment field -- ignored unless [onSaveComment] is also given. */
  initialComment?: string | null
  /** Adds a comment TextField + its own "Save comment" button to the popover when given *and* [commentEditable]
   * -- omitted everywhere the Meetings table renders this box for someone else's column (see the doc comment
   * above). */
  onSaveComment?: (comment: string | null) => void | Promise<void>
}) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)
  const [comment, setComment] = useState(initialComment ?? '')
  const [savingComment, setSavingComment] = useState(false)
  const { gradientPercent, fillWith } = useRatingDisplay()
  // Same small-screen-and-portrait signal MovieSection.tsx uses for its own responsive layout -- a small anchored
  // Popover (two Selects + a multiline comment box + button) is cramped on a phone that size, so this switches to
  // a full-screen Dialog there instead rather than trying to shrink the same layout to fit.
  const isNarrowPortrait = useMediaQuery('(max-width: 600px) and (orientation: portrait)')
  // Whether the comment sub-UI actually renders -- both a save handler must be given *and* this specific row must
  // be comment-editable (see `commentEditable`'s own doc above). Drives every comment-aware layout decision below
  // so a column that can't edit its comment doesn't still reserve the wider, comment-shaped layout for it.
  const showComment = Boolean(onSaveComment) && commentEditable
  const quality = scales.find((s) => s.type === 'QUALITY')
  const sentiment = scales.find((s) => s.type === 'SENTIMENT')
  const qualityOption = quality?.options.find((o) => o.id === qualityOptionId)
  const sentimentOption = sentiment?.options.find((o) => o.id === sentimentOptionId)

  const bothSet = Boolean(qualityOption && sentimentOption)
  const band = bothSet ? gradientPercent : 0
  const half = (100 - band) / 2

  // Rank 1 = worst (last in the scale), N = best (first) -- the option's own `position` is the reverse (0 = best).
  const rankOf = (option: RatingOption, scale: RatingScale) => scale.options.length - option.position

  const contentFor = (option: RatingOption | undefined, scale: RatingScale | undefined) => {
    if (!option || !scale || fillWith === 'none') return ''
    if (fillWith === 'number') return String(rankOf(option, scale))
    if (fillWith === 'initials') return option.label.charAt(0)
    return option.label
  }

  // Sized to the *widest content this scale could ever show*, not whichever option this particular cell happens to
  // have -- every InlineRatingEditor in the table reads the same `scales`/`fillWith`, so they all compute the same
  // number here independently, which is what keeps every cell in a column the same width without lifting this into
  // a shared parent. A scale with more than 9 options needs 2 digits for its top rank (`number` mode); a longer
  // custom label needs more room in `description` mode. `none` never renders text, so it falls back to the `1`
  // floor purely to keep the box a sane non-zero size.
  const maxOptionContentLength = (scale: RatingScale | undefined): number => {
    if (!scale || fillWith === 'none') return 0
    if (fillWith === 'number') return String(scale.options.length).length
    if (fillWith === 'initials') return 1
    return Math.max(...scale.options.map((o) => o.label.length))
  }
  const maxContentLength = Math.max(1, maxOptionContentLength(quality), maxOptionContentLength(sentiment))
  const boxWidth = `calc(${maxContentLength * 2}ch + 10px)`

  const textColorFor = (option: RatingOption | undefined) => {
    if (!option) return undefined
    return strongPastelHex(option.color)
  }

  const memberBorderColor = memberColor ? strongPastelHex(memberColor) : 'rgba(0, 0, 0, 0.18)'
  // No rating at all yet -> a dashed outline in the member's color is the box's only click target (its fill is
  // otherwise fully transparent, see the background gradient below). Once at least one rating is set, the fill
  // color itself defines the box, so the border is dropped entirely rather than outlining an already-colored shape.
  const hasAnyRating = Boolean(qualityOption || sentimentOption)
  const border = hasAnyRating ? 'none' : `1.75px dashed ${memberBorderColor}`
  const tooltip = (
    <Stack spacing={0.5} sx={{ py: 0.25 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.4 }}>
        {memberName}
      </Typography>
      {quality && <TooltipRatingLine label="Quality" option={qualityOption} />}
      {sentiment && <TooltipRatingLine label="Sentiment" option={sentimentOption} />}
    </Stack>
  )

  // Shared between the anchored Popover (desktop/tablet) and the full-screen Dialog (small portrait screens, see
  // isNarrowPortrait above) -- same controls either way, just a different shell around them.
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
      <Tooltip
        title={tooltip}
        slotProps={{ tooltip: { sx: { fontSize: '0.875rem', p: 1.25, maxWidth: 280 } } }}
      >
        <Box
          onClick={
            editable
              ? (e) => {
                  // Re-seeds from the latest `initialComment` on every open, not just once at mount -- `comment`
                  // otherwise stays whatever it was initialized to (often blank, if this box's data was still
                  // loading then) for the component's whole lifetime, since nothing else ever re-runs a useState
                  // initializer. Doing this on open rather than via a useEffect keyed on `initialComment` also
                  // means a background poll refreshing the prop can't stomp on a comment already being typed.
                  setComment(initialComment ?? '')
                  setAnchorEl(e.currentTarget)
                }
              : undefined
          }
          sx={{
            position: 'relative',
            width: boxWidth,
            // `boxWidth` is sized to the scale's worst-case label (see above) so every box in a column lines up,
            // but nothing upstream constrains it -- on a narrow phone with long Description-mode labels this was
            // wider than the viewport itself, and since flexShrink:0 below refuses to shrink it, the whole page
            // gained a horizontal scrollbar. max-width still clamps a flexShrink:0 item's final size per the
            // flexbox spec, so this is a no-op whenever there's room (every sibling box wants the same boxWidth,
            // so a table column already sizes itself to fit it) and only kicks in as this safety net.
            maxWidth: '100%',
            height: 20,
            borderRadius: 0.5,
            overflow: 'hidden',
            flexShrink: 0,
            cursor: editable ? 'pointer' : 'default',
            border,
            boxSizing: 'border-box',
            transition: 'transform 0.1s ease-in-out',
            background: `linear-gradient(90deg, ${qualityOption?.color ?? 'transparent'} 0%, ${qualityOption?.color ?? 'transparent'} ${half}%, ${sentimentOption?.color ?? 'transparent'} ${100 - half}%, ${sentimentOption?.color ?? 'transparent'} 100%)`,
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
                fontSize: 10,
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
                fontSize: 10,
                fontWeight: 800,
                color: textColorFor(sentimentOption),
              }}
            >
              {contentFor(sentimentOption, sentiment)}
            </Box>
          </Box>
        </Box>
      </Tooltip>
      {editable && Boolean(anchorEl) && (
        isNarrowPortrait ? (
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
            {/* `min()`, not a plain minWidth + a separate maxWidth -- CSS resolves a min-width/max-width conflict
             * in min-width's favor, so a plain minWidth here would still force this past the viewport's own edge
             * on a screen narrower than 340px (also causing the whole page to gain a horizontal scrollbar), the
             * exact thing this is meant to prevent. */}
            <Box sx={{ p: 1.5, width: `min(${showComment ? 340 : 160}px, calc(100vw - 32px))` }}>{editorContent}</Box>
          </Popover>
        )
      )}
    </>
  )
}

/** One line of the box's tooltip -- "Quality"/"Sentiment" plus a colored dot and the option's label when rated,
 * or a muted "Not rated" when not, instead of the old single-line "Member: label / label" string (which read as
 * a run-on, and rendered the same flat "no quality rating / no sentiment rating" whether one or both were unset). */
function TooltipRatingLine({ label, option }: { label: string; option: RatingOption | undefined }) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
      {option && <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: option.color, flexShrink: 0 }} />}
      <Typography variant="body2" sx={{ lineHeight: 1.4 }}>
        {label}: {option ? option.label : <Box component="span" sx={{ opacity: 0.7, fontStyle: 'italic' }}>Not rated</Box>}
      </Typography>
    </Stack>
  )
}

/** A rating option's label plus a small colored dot matching its own [RatingOption.color] -- used both for each
 * dropdown [MenuItem] and (via `Select`'s `renderValue`) the closed select's own display, so the picked color is
 * visible without needing to reopen the dropdown. */
function OptionLabel({ option }: { option: RatingOption | undefined }) {
  if (!option) return null
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <Box sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: option.color, flexShrink: 0 }} />
      <span>{option.label}</span>
    </Stack>
  )
}
