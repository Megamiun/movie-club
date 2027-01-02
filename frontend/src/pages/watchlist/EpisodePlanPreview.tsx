import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core'
import CloseIcon from '@mui/icons-material/Close'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import EventIcon from '@mui/icons-material/Event'
import { Box, Button, IconButton, Popover, Stack, Typography } from '@mui/material'
import { useState, type ReactNode } from 'react'
import type { MeetingWithPicks } from '../../api/types'
import { MonthCalendar } from '../../components/MonthCalendar'
import { useDateDisplay } from '../../settings/useDateDisplay'
import { formatMeetingDate } from '../../utils/date'
import { plural } from '../../utils/plural'
import type { PlanEpisode, PlannedMeeting } from './episodePlan'

// The pointer decides, since meetings differ a lot in height. Keyboard drags have no pointer.
const collisionDetection: CollisionDetection = (args) => {
  const underPointer = pointerWithin(args)
  return underPointer.length > 0 ? underPointer : rectIntersection(args)
}

const alreadyThere = ({ movies, episodes }: MeetingWithPicks) =>
  [movies.length > 0 && plural(movies.length, 'movie'), episodes.length > 0 && plural(episodes.length, 'episode')]
    .filter(Boolean)
    .join(', ')

/** The planned meetings with their episodes. Episodes can be dragged between meetings or left out. */
export function EpisodePlanPreview({
  plan,
  meetings,
  onMove,
  onPickDate,
  onLeaveOut,
}: {
  plan: PlannedMeeting[]
  /** Sorted by date. */
  meetings: MeetingWithPicks[]
  /** `index` is one past the end for a new meeting after the last one. */
  onMove: (episodeId: string, index: number) => void
  onPickDate: (index: number, date: string) => void
  onLeaveOut: (episodeId: string) => void
}) {
  const { dateStyle } = useDateDisplay()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  )
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [calendar, setCalendar] = useState<{ index: number; anchor: HTMLElement } | null>(null)

  const withoutMeeting = plan.filter(({ meeting }) => !meeting).flatMap(({ episodes }) => episodes)
  const dragged = plan.flatMap(({ episodes }) => episodes).find(({ episode }) => episode.id === draggedId)
  const lastDate = plan.at(-1)?.meeting?.date
  const nextMeeting = lastDate && meetings.find(({ date }) => date > lastDate)
  const previousDate = calendar && calendar.index > 0 ? (plan[calendar.index - 1]?.meeting?.date ?? '') : ''

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setDraggedId(null)
    if (!over) return
    const index = Number(over.id)
    const alreadyIn = plan[index]?.episodes.some(({ episode }) => episode.id === active.id)
    if (!alreadyIn) onMove(String(active.id), index)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={({ active }) => setDraggedId(String(active.id))}
      onDragCancel={() => setDraggedId(null)}
      onDragEnd={handleDragEnd}
    >
      <Stack spacing={0.5}>
        {plan.map(
          ({ meeting, episodes }, index) =>
            meeting && (
              <MeetingDropArea key={index} index={index}>
                <Stack direction="row" useFlexGap sx={{ columnGap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Button
                    size="small"
                    startIcon={<EventIcon fontSize="small" />}
                    onClick={(event) => setCalendar({ index, anchor: event.currentTarget })}
                    title="Change meeting"
                  >
                    {formatMeetingDate(meeting.date, dateStyle)}
                  </Button>
                  {alreadyThere(meeting) && (
                    <Typography variant="caption" color="text.secondary">
                      Already has {alreadyThere(meeting)}
                    </Typography>
                  )}
                </Stack>
                {episodes.length === 0 && (
                  <Typography variant="body2" color="text.disabled" sx={{ pl: 1 }}>
                    Nothing from this series
                  </Typography>
                )}
                {episodes.map((item) => (
                  <EpisodeRow
                    key={item.episode.id}
                    item={item}
                    meetingDate={meeting.date}
                    onLeaveOut={() => onLeaveOut(item.episode.id)}
                  />
                ))}
              </MeetingDropArea>
            ),
        )}
        {withoutMeeting.length > 0 && (
          <Box sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              No meeting left for these, so they stay unscheduled.
              {plan[0].meeting && ' Drag one to a meeting to fit it in.'}
            </Typography>
            {withoutMeeting.map((item) => (
              <EpisodeRow key={item.episode.id} item={item} onLeaveOut={() => onLeaveOut(item.episode.id)} />
            ))}
          </Box>
        )}
        {dragged && nextMeeting && (
          <MeetingDropArea index={plan.length}>
            <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>
              Drop here for {formatMeetingDate(nextMeeting.date, dateStyle)}
            </Typography>
          </MeetingDropArea>
        )}
      </Stack>

      <DragOverlay>
        {dragged && (
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', p: 0.5, borderRadius: 1, boxShadow: 4, bgcolor: 'background.paper' }}
          >
            <DragIndicatorIcon fontSize="small" color="disabled" />
            <EpisodeLabel item={dragged} />
          </Stack>
        )}
      </DragOverlay>

      {calendar && plan[calendar.index] && (
        <Popover
          open
          anchorEl={calendar.anchor}
          onClose={() => setCalendar(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          slotProps={{ paper: { sx: { p: 2, width: 300 } } }}
        >
          <MonthCalendar
            meetingDates={new Set(meetings.map(({ date }) => date).filter((date) => date > previousDate))}
            selected={plan[calendar.index].meeting?.date ?? null}
            initialDate={plan[calendar.index].meeting?.date}
            onSelect={(date) => {
              onPickDate(calendar.index, date)
              setCalendar(null)
            }}
          />
          {calendar.index < plan.length - 1 && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              The meetings after it follow.
            </Typography>
          )}
        </Popover>
      )}
    </DndContext>
  )
}

function MeetingDropArea({ index, children }: { index: number; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: String(index) })
  return (
    <Box
      ref={setNodeRef}
      data-meeting-index={index}
      sx={{ py: 0.5, borderRadius: 1, bgcolor: isOver ? 'action.hover' : undefined }}
    >
      {children}
    </Box>
  )
}

function EpisodeLabel({ item }: { item: PlanEpisode }) {
  return (
    <Typography variant="body2" component="span" sx={{ overflowWrap: 'anywhere' }}>
      <Box component="span" sx={{ color: 'text.secondary', mr: 1 }}>
        {item.code}
      </Box>
      {item.title}
    </Typography>
  )
}

function EpisodeRow({
  item,
  meetingDate,
  onLeaveOut,
}: {
  item: PlanEpisode
  meetingDate?: string
  onLeaveOut: () => void
}) {
  const { dateStyle } = useDateDisplay()
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: item.episode.id })
  const { airDate } = item.episode
  return (
    <Stack
      ref={setNodeRef}
      direction="row"
      spacing={1}
      sx={{ alignItems: 'center', pl: 0.5, opacity: isDragging ? 0.4 : 1 }}
    >
      <Box
        {...attributes}
        {...listeners}
        aria-label={`Move ${item.code}`}
        title="Drag to another meeting"
        sx={{ display: 'flex', py: 0.5, cursor: 'grab', color: 'text.disabled', touchAction: 'none' }}
      >
        <DragIndicatorIcon fontSize="small" />
      </Box>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <EpisodeLabel item={item} />
        {meetingDate && airDate && airDate > meetingDate && (
          <Typography variant="body2" component="span" sx={{ color: 'warning.main', ml: 1 }}>
            Airs {formatMeetingDate(airDate, dateStyle)}
          </Typography>
        )}
      </Box>
      <IconButton size="small" onClick={onLeaveOut} aria-label={`Leave out ${item.code}`} title="Leave out">
        <CloseIcon fontSize="small" />
      </IconButton>
    </Stack>
  )
}
