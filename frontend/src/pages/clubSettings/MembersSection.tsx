import DeleteIcon from '@mui/icons-material/Delete'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState, type FormEvent, type ReactNode } from 'react'
import { authApi } from '../../api/auth'
import { clubsApi } from '../../api/clubs'
import { ApiError } from '../../api/client'
import type { ClubDetail, ClubMember, MemberSummary } from '../../api/types'
import { MemberSearchAutocomplete } from '../../components/MemberSearchAutocomplete'
import { PastelColorPicker } from '../../components/PastelColorPicker'
import { useAuth } from '../../auth/useAuth'

function rotationIdsFrom(club: ClubDetail) {
  return [...club.members].sort((a, b) => a.rotationOrder - b.rotationOrder).map((m) => m.memberId)
}

/** A members-table row that can be dragged by its handle to set the rotation order. */
function SortableMemberRow({
  memberId,
  editable,
  children,
}: {
  memberId: string
  editable: boolean
  children: ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: memberId,
    disabled: !editable,
  })
  return (
    <TableRow
      ref={setNodeRef}
      sx={{ opacity: isDragging ? 0.5 : 1, transform: CSS.Transform.toString(transform), transition }}
    >
      <TableCell sx={{ width: 40, p: 0, pl: 1 }}>
        <IconButton
          size="small"
          disabled={!editable}
          aria-label="Drag to reorder"
          sx={{ touchAction: 'none', cursor: editable ? 'grab' : 'default' }}
          {...attributes}
          {...listeners}
        >
          <DragIndicatorIcon fontSize="small" />
        </IconButton>
      </TableCell>
      {children}
    </TableRow>
  )
}

export function MembersSection({
  club,
  refresh,
  refreshColor,
}: {
  club: ClubDetail
  refresh: () => void
  refreshColor: () => void
}) {
  const { member: me } = useAuth()
  const myMembership = club.members.find((m) => m.memberId === me?.id)
  const isAdmin = myMembership?.role === 'ADMIN'
  const [selectedMember, setSelectedMember] = useState<MemberSummary | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const rotationIds = club.members
    .map((m) => m.memberId)
    .sort()
    .join(',')
  const [order, setOrder] = useState(() => rotationIdsFrom(club))
  const [syncedRotationIds, setSyncedRotationIds] = useState(rotationIds)
  if (rotationIds !== syncedRotationIds) {
    setSyncedRotationIds(rotationIds)
    setOrder(rotationIdsFrom(club))
  }
  const orderedMembers = order.flatMap((id) => club.members.filter((m) => m.memberId === id))
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const previous = order
    const next = arrayMove(order, order.indexOf(String(active.id)), order.indexOf(String(over.id)))
    setOrder(next)
    setError(null)
    try {
      await clubsApi.updateRotation(club.id, next)
      refreshColor()
    } catch (err) {
      setOrder((current) => (current === next ? previous : current))
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const openAddDialog = () => {
    setAddError(null)
    setAddOpen(true)
  }

  const closeAddDialog = () => {
    setAddOpen(false)
    setSelectedMember(null)
    setInviteEmail('')
  }

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedMember) return
    setAddError(null)
    try {
      await clubsApi.addMember(club.id, selectedMember.id, 'MEMBER')
      closeAddDialog()
      refresh()
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleInviteAndAdd = async (event: FormEvent) => {
    event.preventDefault()
    setAddError(null)
    try {
      const invited = await authApi.invite(inviteEmail)
      await clubsApi.addMember(club.id, invited.memberId, 'MEMBER')
      closeAddDialog()
      refresh()
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleRoleChange = async (targetMemberId: string, newRole: string) => {
    try {
      await clubsApi.changeRole(club.id, targetMemberId, newRole)
      refresh()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleRemove = async (targetMemberId: string) => {
    try {
      await clubsApi.removeMember(club.id, targetMemberId)
      refresh()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        Members
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <Paper>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={isAdmin ? handleDragEnd : undefined}
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell />
                <TableCell>Color</TableCell>
                <TableCell>Name</TableCell>
                <TableCell>Role</TableCell>
                <TableCell align="center">Reviews public</TableCell>
                <TableCell align="center">Watchlist public</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <SortableContext items={order} strategy={verticalListSortingStrategy}>
              <TableBody>
                {orderedMembers.map((m) => (
                  <SortableMemberRow key={m.memberId} memberId={m.memberId} editable={isAdmin}>
                    <TableCell>
                      <MemberColorEditor
                        clubId={club.id}
                        member={m}
                        editable={isAdmin || m.memberId === me?.id}
                        onChange={refreshColor}
                        onError={setError}
                      />
                    </TableCell>
                    <TableCell>{m.name}</TableCell>
                    <TableCell>
                      <Select
                        size="small"
                        value={m.role}
                        onChange={(e) => handleRoleChange(m.memberId, e.target.value)}
                      >
                        <MenuItem value="ADMIN">ADMIN</MenuItem>
                        <MenuItem value="MEMBER">MEMBER</MenuItem>
                      </Select>
                    </TableCell>
                    <TableCell align="center">
                      <MemberVisibilityCheckbox
                        clubId={club.id}
                        member={m}
                        field="reviewsPublic"
                        editable={isAdmin || m.memberId === me?.id}
                        onChange={refreshColor}
                        onError={setError}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <MemberVisibilityCheckbox
                        clubId={club.id}
                        member={m}
                        field="watchlistPublic"
                        editable={isAdmin || m.memberId === me?.id}
                        onChange={refreshColor}
                        onError={setError}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <IconButton size="small" onClick={() => handleRemove(m.memberId)} title="Remove member">
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </SortableMemberRow>
                ))}
              </TableBody>
            </SortableContext>
          </Table>
        </DndContext>
      </Paper>
      <Button variant="outlined" onClick={openAddDialog} sx={{ mt: 2 }}>
        Add member
      </Button>
      <Dialog open={addOpen} onClose={closeAddDialog} fullWidth maxWidth="xs">
        <DialogTitle>Add member</DialogTitle>
        <DialogContent>
          {addError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {addError}
            </Alert>
          )}
          <Stack spacing={3}>
            <Box component="form" onSubmit={handleAdd} sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <MemberSearchAutocomplete
                value={selectedMember}
                onChange={setSelectedMember}
                excludeMemberIds={club.members.map((m) => m.memberId)}
                label="Search members"
                required
              />
              <Button type="submit" variant="outlined" disabled={!selectedMember}>
                Add
              </Button>
            </Box>
            <Box component="form" onSubmit={handleInviteAndAdd}>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Not on the platform yet? Invite by email.
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <TextField
                  label="Email to invite"
                  type="email"
                  size="small"
                  fullWidth
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  required
                />
                <Button type="submit" variant="outlined">
                  Invite
                </Button>
              </Box>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeAddDialog}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

function MemberColorEditor({
  clubId,
  member,
  editable,
  onChange,
  onError,
}: {
  clubId: string
  member: ClubMember
  editable: boolean
  onChange: () => void
  onError: (message: string) => void
}) {
  const [color, setColor] = useState(member.color ?? '#9E9E9E')

  const handleChange = async (value: string) => {
    setColor(value)
    try {
      await clubsApi.updateColor(clubId, member.memberId, value)
      onChange()
    } catch (err) {
      setColor(member.color ?? '#9E9E9E')
      onError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  if (!editable) {
    return <Box sx={{ width: 24, height: 24, borderRadius: '50%', bgcolor: color }} />
  }

  return <PastelColorPicker value={color} onChange={setColor} onCommit={handleChange} width={100} height={24} />
}

/** One checkbox for either `reviewsPublic` or `watchlistPublic` -- same self-or-admin editability and optimistic-
 * set/rollback-on-error pattern as [MemberColorEditor] above, just toggling a boolean PATCH instead of a color. */
function MemberVisibilityCheckbox({
  clubId,
  member,
  field,
  editable,
  onChange,
  onError,
}: {
  clubId: string
  member: ClubMember
  field: 'reviewsPublic' | 'watchlistPublic'
  editable: boolean
  onChange: () => void
  onError: (message: string) => void
}) {
  const [checked, setChecked] = useState(member[field])

  const handleChange = async (value: boolean) => {
    setChecked(value)
    try {
      if (field === 'reviewsPublic') await clubsApi.updateReviewsPublic(clubId, member.memberId, value)
      else await clubsApi.updateWatchlistPublic(clubId, member.memberId, value)
      onChange()
    } catch (err) {
      setChecked(member[field])
      onError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Checkbox size="small" checked={checked} disabled={!editable} onChange={(e) => handleChange(e.target.checked)} />
  )
}
