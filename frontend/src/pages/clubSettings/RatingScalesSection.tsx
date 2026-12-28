import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState, type FormEvent, type ReactNode } from 'react'
import { clubsApi } from '../../api/clubs'
import { ApiError } from '../../api/client'
import type { RatingOption, RatingScale } from '../../api/types'
import { AsyncState } from '../../components/AsyncState'
import { EmojiPickerField } from '../../components/EmojiPickerField'
import { PastelColorPicker } from '../../components/PastelColorPicker'
import { hueToPastelHex } from '../../utils/pastelColor'
import { useAsync } from '../../hooks/useAsync'

function SortableOptionRow({ optionId, children }: { optionId: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: optionId })
  return (
    <Stack
      ref={setNodeRef}
      direction="row"
      spacing={1}
      sx={{
        alignItems: 'center',
        opacity: isDragging ? 0.5 : 1,
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      <IconButton
        size="small"
        aria-label="Drag to reorder"
        sx={{ touchAction: 'none', cursor: 'grab' }}
        {...attributes}
        {...listeners}
      >
        <DragIndicatorIcon fontSize="small" />
      </IconButton>
      {children}
    </Stack>
  )
}

export function RatingScalesSection({ clubId }: { clubId: string }) {
  const { data: scales, loading, error, silentReload } = useAsync(() => clubsApi.getRatingScales(clubId), [clubId])

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        Rating scales
      </Typography>
      <AsyncState loading={loading} error={error}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          {scales?.map((scale) => (
            <RatingScaleCard key={scale.id} clubId={clubId} scale={scale} onChange={silentReload} />
          ))}
        </Stack>
      </AsyncState>
    </Box>
  )
}

function RatingScaleCard({ clubId, scale, onChange }: { clubId: string; scale: RatingScale; onChange: () => void }) {
  const sortedOptions = [...scale.options].sort((a, b) => a.position - b.position)
  const optionIds = sortedOptions.map((o) => o.id).join(',')
  const [order, setOrder] = useState(() => sortedOptions.map((o) => o.id))
  const [syncedOptionIds, setSyncedOptionIds] = useState(optionIds)
  if (optionIds !== syncedOptionIds) {
    setSyncedOptionIds(optionIds)
    setOrder(sortedOptions.map((o) => o.id))
  }
  const orderedOptions = order.flatMap((id) => sortedOptions.filter((o) => o.id === id))
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const [error, setError] = useState<string | null>(null)
  const [newLabel, setNewLabel] = useState('')
  const [newColor, setNewColor] = useState(hueToPastelHex(0))
  const [newEmoji, setNewEmoji] = useState('')

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const previous = order
    const next = arrayMove(order, order.indexOf(String(active.id)), order.indexOf(String(over.id)))
    setOrder(next)
    setError(null)
    try {
      await clubsApi.updateRatingOptionOrder(clubId, scale.id, next)
      onChange()
    } catch (err) {
      setOrder((current) => (current === next ? previous : current))
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    try {
      await clubsApi.createRatingOption(clubId, scale.id, newLabel, newColor, newEmoji.trim() || undefined)
      setNewLabel('')
      setNewEmoji('')
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Paper sx={{ p: 2, flex: 1 }}>
      <Typography variant="subtitle2" gutterBottom>
        {scale.type}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 1 }}>
          {error}
        </Alert>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <Stack spacing={1}>
            {orderedOptions.map((option) => (
              <SortableOptionRow key={option.id} optionId={option.id}>
                <RatingOptionEditor
                  clubId={clubId}
                  option={option}
                  otherOptions={sortedOptions.filter((o) => o.id !== option.id)}
                  canDelete={sortedOptions.length > 1}
                  onChange={onChange}
                />
              </SortableOptionRow>
            ))}
          </Stack>
        </SortableContext>
      </DndContext>
      <Box component="form" onSubmit={handleAdd} sx={{ mt: 1.5 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Box sx={{ width: 34, flexShrink: 0 }} />
          <PastelColorPicker value={newColor} onChange={setNewColor} width={100} height={24} />
          <EmojiPickerField value={newEmoji} onChange={setNewEmoji} />
          <TextField
            size="small"
            variant="standard"
            placeholder="New option"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            sx={{ flexGrow: 1 }}
          />
          <IconButton size="small" type="submit" disabled={!newLabel.trim()} title="Add option">
            <AddIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Box>
    </Paper>
  )
}

function RatingOptionEditor({
  clubId,
  option,
  otherOptions,
  canDelete,
  onChange,
}: {
  clubId: string
  option: RatingOption
  otherOptions: RatingOption[]
  canDelete: boolean
  onChange: () => void
}) {
  const [label, setLabel] = useState(option.label)
  const [color, setColor] = useState(option.color)
  const [emoji, setEmoji] = useState(option.emoji ?? '')
  const [error, setError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const handleBlurSave = async (overrides: { color?: string; emoji?: string } = {}) => {
    const savedColor = overrides.color ?? color
    const savedEmoji = overrides.emoji ?? emoji
    if (label === option.label && savedColor === option.color && savedEmoji === (option.emoji ?? '')) return
    setError(null)
    try {
      await clubsApi.updateRatingOption(clubId, option.id, { label, color: savedColor, emoji: savedEmoji })
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexGrow: 1, minWidth: 0 }}>
      <PastelColorPicker
        value={color}
        onChange={setColor}
        onCommit={(hex) => handleBlurSave({ color: hex })}
        width={100}
        height={24}
      />
      <EmojiPickerField value={emoji} onChange={setEmoji} onCommit={(picked) => handleBlurSave({ emoji: picked })} />
      <TextField
        size="small"
        variant="standard"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onBlur={() => handleBlurSave()}
        sx={{ flexGrow: 1 }}
      />
      <IconButton size="small" onClick={() => setDeleteOpen(true)} disabled={!canDelete} title="Delete option">
        <DeleteIcon fontSize="small" />
      </IconButton>
      {error && <Alert severity="error">{error}</Alert>}
      {deleteOpen && (
        <DeleteRatingOptionDialog
          clubId={clubId}
          option={option}
          otherOptions={otherOptions}
          onClose={() => setDeleteOpen(false)}
          onDeleted={onChange}
        />
      )}
    </Stack>
  )
}

function DeleteRatingOptionDialog({
  clubId,
  option,
  otherOptions,
  onClose,
  onDeleted,
}: {
  clubId: string
  option: RatingOption
  otherOptions: RatingOption[]
  onClose: () => void
  onDeleted: () => void
}) {
  const [reassignTo, setReassignTo] = useState(otherOptions[0]?.id ?? '')
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    setError(null)
    try {
      await clubsApi.deleteRatingOption(clubId, option.id, reassignTo)
      onDeleted()
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Dialog open onClose={onClose}>
      <DialogTitle>Delete &ldquo;{option.label}&rdquo;?</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Any existing rating using this option will be moved to the option you pick below.
        </Typography>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Select size="small" fullWidth value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
          {otherOptions.map((o) => (
            <MenuItem key={o.id} value={o.id}>
              {o.label}
            </MenuItem>
          ))}
        </Select>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button color="error" onClick={handleConfirm} disabled={!reassignTo}>
          Delete
        </Button>
      </DialogActions>
    </Dialog>
  )
}
