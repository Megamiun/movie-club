import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import { Alert, Avatar, Box, Chip, Divider, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material'
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DraggableAttributes,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Fragment, useRef, useState, type KeyboardEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ApiError } from '../api/client'
import { clubsApi } from '../api/clubs'
import { rankingApi } from '../api/ranking'
import type { RankedMovie, RatingOption } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { contrastTextColor } from '../utils/color'
import { resolveTitle, type LanguagePreferences } from '../utils/title'

/** A member's rated movies: the ones they've placed come first in their own order, the rest follow with no
 * position. Only the member can reorder their own list; anyone else sees it read-only. Drag ends apply
 * optimistically and roll back on a failed save. */
export function RankingPage() {
  const { club } = useOutletContext<ClubOutletContext>()
  const { member } = useAuth()
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null)
  const [dragError, setDragError] = useState<string | null>(null)
  const memberId = selectedMemberId ?? member?.id ?? club.members[0]?.memberId ?? null
  const isOwnList = memberId !== null && memberId === member?.id

  const {
    data: ranked,
    loading,
    error,
    silentReload,
    setData,
  } = useAsync(
    () => (memberId ? rankingApi.listMovies(club.id, memberId) : Promise.resolve([] as RankedMovie[])),
    [club.id, memberId],
  )
  const { data: scales, silentReload: silentReloadScales } = useAsync(
    () => clubsApi.getRatingScales(club.id),
    [club.id],
  )

  useSmartPolling(() => {
    silentReload()
    silentReloadScales()
  }, 7500)

  const optionById = new Map<string, RatingOption>(
    (scales ?? []).flatMap((scale) => scale.options).map((option) => [option.id, option]),
  )
  const languagePrefs: LanguagePreferences = {
    preferredLanguages: club.preferredLanguages,
    ignoredLanguages: club.ignoredLanguages,
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const rankedCount = (ranked ?? []).filter((item) => item.position !== null).length

  const moveTo = async (movieId: string, newIndex: number) => {
    if (!ranked) return

    const previous = ranked
    setData(() => withMove(ranked, movieId, newIndex))
    setDragError(null)
    try {
      await rankingApi.moveMovie(club.id, movieId, newIndex)
      silentReload()
    } catch (err) {
      setData(() => previous)
      setDragError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const [draggingUnranked, setDraggingUnranked] = useState(false)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  const [draggedUnranked, setDraggedUnranked] = useState<RankedMovie | null>(null)

  const handleDragStart = (event: DragStartEvent) => {
    const dragged = ranked?.find((item) => item.movieId === event.active.id)
    setDraggedUnranked(dragged?.position === null ? dragged : null)
    setDraggingUnranked(dragged?.position === null)
  }

  const handleDragOver = (event: DragOverEvent) => {
    if (event.over?.id === END_ZONE_ID) {
      setDropIndex(rankedCount)
      return
    }
    const index = ranked?.findIndex((item) => item.movieId === event.over?.id) ?? -1
    setDropIndex(index === -1 ? null : index)
  }

  const endDrag = () => {
    setDraggingUnranked(false)
    setDraggedUnranked(null)
    setDropIndex(null)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    endDrag()
    const { active, over } = event
    if (!over || !ranked) return
    const dragged = ranked.find((item) => item.movieId === active.id)
    const newIndex = over.id === END_ZONE_ID ? rankedCount : ranked.findIndex((item) => item.movieId === over.id)
    if (!dragged || newIndex === -1) return
    void moveTo(dragged.movieId, newIndex)
  }

  const placedIds = (ranked ?? []).filter((item) => item.position !== null).map((item) => item.movieId)
  /** The drop goes before the first ranked row whose middle is below the pointer, so the gaps between rows count too. */
  const collisionInRankedArea: CollisionDetection = ({ pointerCoordinates, droppableRects, droppableContainers }) => {
    if (!pointerCoordinates) return []
    const rowsAbovePointer = placedIds.filter((id) => {
      const rect = droppableRects.get(id)
      return rect !== undefined && rect.top + rect.height / 2 < pointerCoordinates.y
    }).length
    const targetId = rowsAbovePointer < placedIds.length ? placedIds[rowsAbovePointer] : END_ZONE_ID
    const container = droppableContainers.find((c) => c.id === targetId)
    return container ? [{ id: targetId, data: { droppableContainer: container, value: 0 } }] : []
  }

  const selectedName = club.members.find((m) => m.memberId === memberId)?.name ?? ''

  return (
    <Box>
      <Stack
        direction="row"
        spacing={2}
        sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}
      >
        <Typography variant="h5">Ranking</Typography>
        <TextField
          select
          size="small"
          label="Member"
          value={memberId ?? ''}
          onChange={(event) => setSelectedMemberId(event.target.value)}
          sx={{ minWidth: 200 }}
        >
          {club.members.map((clubMember) => (
            <MenuItem key={clubMember.memberId} value={clubMember.memberId}>
              {clubMember.name}
            </MenuItem>
          ))}
        </TextField>
      </Stack>

      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        {isOwnList
          ? 'Drag or type a position to rank your rated movies. Movies you have not placed are listed at the bottom.'
          : `${selectedName}'s ranked movies, in their own order.`}
      </Typography>

      {dragError && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {dragError}
        </Alert>
      )}

      <AsyncState loading={loading} error={error}>
        {ranked && ranked.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 3 }}>
            No rated movies to rank yet.
          </Typography>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={collisionInRankedArea}
            measuring={{ droppable: { strategy: MeasuringStrategy.BeforeDragging } }}
            onDragStart={isOwnList ? handleDragStart : undefined}
            onDragOver={isOwnList ? handleDragOver : undefined}
            onDragEnd={isOwnList ? handleDragEnd : undefined}
            onDragCancel={endDrag}
          >
            <SortableContext items={placedIds} strategy={verticalListSortingStrategy}>
              <Stack spacing={1} sx={{ mt: 2 }}>
                {(ranked ?? []).map((item, index) => (
                  <Fragment key={item.movieId}>
                    {index === rankedCount && (
                      <EndZone
                        active={isOwnList && draggingUnranked && dropIndex === rankedCount}
                        enabled={isOwnList}
                      />
                    )}
                    {draggingUnranked && index < rankedCount && index === dropIndex && <DropSlot />}
                    {item.position === null ? (
                      <UnrankedMovieRow
                        item={item}
                        total={ranked?.length ?? 0}
                        editable={isOwnList}
                        onMoveTo={moveTo}
                        optionById={optionById}
                        languagePrefs={languagePrefs}
                      />
                    ) : (
                      <RankedMovieRow
                        item={item}
                        total={ranked?.length ?? 0}
                        editable={isOwnList}
                        onMoveTo={moveTo}
                        optionById={optionById}
                        languagePrefs={languagePrefs}
                      />
                    )}
                  </Fragment>
                ))}
              </Stack>
            </SortableContext>
            <DragOverlay>
              {draggedUnranked && <DragPreview movie={draggedUnranked} languagePrefs={languagePrefs} />}
            </DragOverlay>
          </DndContext>
        )}
      </AsyncState>
    </Box>
  )
}

type MovieRowProps = {
  item: RankedMovie
  total: number
  editable: boolean
  onMoveTo: (movieId: string, newIndex: number) => void
  optionById: Map<string, RatingOption>
  languagePrefs: LanguagePreferences
}

type DragState = {
  setNodeRef: (node: HTMLElement | null) => void
  attributes: DraggableAttributes
  listeners: ReturnType<typeof useDraggable>['listeners']
  style: { transform?: string; transition?: string }
  isDragging: boolean
}

/** Ranked rows take part in sorting, so the rows around a dragged one make room. */
function RankedMovieRow(props: MovieRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.item.movieId,
    disabled: !props.editable,
  })
  return (
    <MovieRowView
      {...props}
      drag={{
        setNodeRef,
        attributes,
        listeners,
        style: { transform: CSS.Transform.toString(transform), transition },
        isDragging,
      }}
    />
  )
}

/** Unranked rows are only draggable, not sortable: they never make room for each other or for the ranked rows. */
function UnrankedMovieRow(props: MovieRowProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: props.item.movieId,
    disabled: !props.editable,
  })
  return (
    <MovieRowView
      {...props}
      drag={{
        setNodeRef,
        attributes,
        listeners,
        style: {},
        isDragging,
      }}
    />
  )
}

function MovieRowView({
  item,
  total,
  editable,
  onMoveTo,
  optionById,
  languagePrefs,
  drag,
}: MovieRowProps & { drag: DragState }) {
  const { attributes, listeners, setNodeRef, style, isDragging } = drag
  const quality = item.qualityOptionId ? optionById.get(item.qualityOptionId) : undefined
  const sentiment = item.sentimentOptionId ? optionById.get(item.sentimentOptionId) : undefined
  const title = resolveTitle(
    {
      originalTitle: item.originalTitle,
      originalLanguage: item.originalLanguage,
      translations: item.translations,
      customTitle: null,
      displayTitlePreference: 'ORIGINAL',
      displayLanguageCode: null,
    },
    languagePrefs,
  )

  return (
    <Paper
      ref={setNodeRef}
      variant="outlined"
      sx={{
        p: 1,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        ...style,
        opacity: isDragging ? 0.6 : 1,
      }}
    >
      {editable && (
        <Box
          {...attributes}
          {...listeners}
          sx={{ display: 'flex', cursor: 'grab', touchAction: 'none', color: 'text.secondary' }}
        >
          <DragIndicatorIcon />
        </Box>
      )}
      {editable ? (
        <PositionInput
          key={item.position ?? 'unranked'}
          position={item.position}
          total={total}
          onCommit={(newIndex) => onMoveTo(item.movieId, newIndex)}
        />
      ) : (
        <Typography sx={{ minWidth: 28, textAlign: 'right', color: 'text.secondary' }}>
          {item.position === null ? '' : item.position + 1}
        </Typography>
      )}
      <Avatar variant="rounded" src={item.posterUrl ?? undefined} alt="" sx={{ width: 48, height: 72 }} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography noWrap>{title}</Typography>
        {item.year !== null && (
          <Typography variant="caption" color="text.secondary">
            {item.year}
          </Typography>
        )}
        {item.director !== null && (
          <Typography variant="caption" color="text.secondary" component="div" noWrap>
            {item.director}
          </Typography>
        )}
      </Box>
      {quality && <RatingChip option={quality} />}
      {sentiment && <RatingChip option={sentiment} />}
    </Paper>
  )
}

/** Rearranges the list the way the server will: the movie leaves its spot and lands at `targetIndex` among the
 * placed movies (clamped to the end), so a movie dropped into the unplaced area becomes placed at the bottom. */
function withMove(list: RankedMovie[], movieId: string, targetIndex: number): RankedMovie[] {
  const moving = list.find((item) => item.movieId === movieId)
  if (!moving) return list
  const placed = list.filter((item) => item.position !== null && item.movieId !== movieId)
  const unplaced = list.filter((item) => item.position === null && item.movieId !== movieId)
  const at = Math.min(Math.max(targetIndex, 0), placed.length)
  const nextPlaced = [...placed.slice(0, at), moving, ...placed.slice(at)]
  return [
    ...nextPlaced.map((item, index) => ({ ...item, position: index })),
    ...unplaced.map((item) => ({ ...item, position: null })),
  ]
}

const END_ZONE_ID = 'ranked-end'
const ROW_HEIGHT = 76

function DragPreview({ movie, languagePrefs }: { movie: RankedMovie; languagePrefs: LanguagePreferences }) {
  const title = resolveTitle(
    {
      originalTitle: movie.originalTitle,
      originalLanguage: movie.originalLanguage,
      translations: movie.translations,
      customTitle: null,
      displayTitlePreference: 'ORIGINAL',
      displayLanguageCode: null,
    },
    languagePrefs,
  )
  return (
    <Paper
      variant="outlined"
      sx={{ p: 1, display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 280, boxShadow: 4 }}
    >
      <Avatar variant="rounded" src={movie.posterUrl ?? undefined} alt="" sx={{ width: 48, height: 72 }} />
      <Typography noWrap>{title}</Typography>
    </Paper>
  )
}

/** The divider between ranked and unranked, one row tall. It is also the drop target for putting a movie last,
 * and turns into the drop slot while a movie is held over it. */
function EndZone({ active, enabled }: { active: boolean; enabled: boolean }) {
  const { setNodeRef } = useDroppable({ id: END_ZONE_ID, disabled: !enabled })
  return (
    <Box ref={setNodeRef} sx={{ height: ROW_HEIGHT, display: 'flex', alignItems: 'center' }}>
      {active ? <DropSlot /> : <Divider sx={{ width: '100%' }} />}
    </Box>
  )
}

function DropSlot() {
  return (
    <Box
      sx={{
        width: '100%',
        height: ROW_HEIGHT,
        borderRadius: 1,
        border: 2,
        borderStyle: 'dashed',
        borderColor: 'divider',
      }}
    />
  )
}

function RatingChip({ option }: { option: RatingOption }) {
  return (
    <Chip
      size="small"
      label={option.label}
      sx={{ bgcolor: option.color, color: contrastTextColor(option.color), display: { xs: 'none', sm: 'inline-flex' } }}
    />
  )
}

/** Editable 1-based rank, like Steam's own position box: type a number and press Enter (or leave the field) to
 * move the movie there. A number past the end moves it to last; non-numeric input reverts. Escape reverts too.
 * The parent keys this by position, so the draft resets whenever the saved position changes. */
function PositionInput({
  position,
  total,
  onCommit,
}: {
  position: number | null
  total: number
  onCommit: (newIndex: number) => void
}) {
  const shown = position === null ? '' : String(position + 1)
  const [draft, setDraft] = useState(shown)
  const cancelledRef = useRef(false)

  const commit = () => {
    if (cancelledRef.current) {
      cancelledRef.current = false
      setDraft(shown)
      return
    }
    const wanted = Number.parseInt(draft, 10)
    const newIndex = Math.min(wanted, total) - 1
    if (Number.isNaN(wanted) || wanted < 1 || newIndex === position) {
      setDraft(shown)
      return
    }
    onCommit(newIndex)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur()
    if (event.key === 'Escape') {
      cancelledRef.current = true
      event.currentTarget.blur()
    }
  }

  return (
    <TextField
      size="small"
      value={draft}
      onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
      onBlur={commit}
      onFocus={(event) => event.target.select()}
      slotProps={{
        htmlInput: {
          inputMode: 'numeric',
          'aria-label': 'Position',
          style: { textAlign: 'right' },
          onKeyDown: handleKeyDown,
        },
      }}
      sx={{ width: `calc(${String(total).length}ch + 28px)`, flexShrink: 0 }}
    />
  )
}
