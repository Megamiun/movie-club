import AddIcon from '@mui/icons-material/Add'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteIcon from '@mui/icons-material/Delete'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useOutletContext } from 'react-router-dom'
import { authApi } from '../api/auth'
import { clubsApi } from '../api/clubs'
import { ApiError } from '../api/client'
import { importApi } from '../api/importApi'
import type {
  ClubDetail,
  ClubMember,
  ImportMemberMapping,
  ImportResult,
  ImportType,
  MemberSummary,
  RatingOption,
  RatingScale,
} from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { EmojiPickerField } from '../components/EmojiPickerField'
import { MemberAutocomplete } from '../components/MemberAutocomplete'
import { MemberSearchAutocomplete } from '../components/MemberSearchAutocomplete'
import { PastelColorPicker } from '../components/PastelColorPicker'
import { hueToPastelHex } from '../utils/pastelColor'
import { useAuth } from '../auth/AuthContext'
import { useAsync } from '../hooks/useAsync'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { ISO_639_1_CODES, isValidLanguageCode, languageName, normalizeLanguageCode } from '../utils/language'

export function ClubSettingsPage() {
  const { club, reload, silentReload } = useOutletContext<ClubOutletContext>()

  return (
    <Stack spacing={4}>
      <Typography variant="h5">Settings</Typography>
      <PublicVisibilitySection club={club} onChange={silentReload} />
      <MembersSection club={club} refresh={reload} refreshColor={silentReload} />
      <RatingScalesSection clubId={club.id} />
      <LanguagePreferencesSection club={club} onChange={silentReload} />
      <ImportSection club={club} />
    </Stack>
  )
}

/** Admin-only public-viewable toggle -- immediate PATCH, same silent-reload pattern as the sections below. */
function PublicVisibilitySection({ club, onChange }: { club: ClubDetail; onChange: () => void }) {
  const { member: me } = useAuth()
  const myMembership = club.members.find((m) => m.memberId === me?.id)
  const isAdmin = myMembership?.role === 'ADMIN'
  const [checked, setChecked] = useState(club.isPubliclyViewable)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setChecked(club.isPubliclyViewable)
  }, [club.isPubliclyViewable])

  if (!isAdmin) return null

  const publicUrl = `${window.location.origin}/clubs/${club.id}`

  const handleChange = async (value: boolean) => {
    setChecked(value)
    setError(null)
    try {
      await clubsApi.updatePublicVisibility(club.id, value)
      onChange()
    } catch (err) {
      setChecked(club.isPubliclyViewable)
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(publicUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        Public visibility
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 1 }}>
          {error}
        </Alert>
      )}
      <FormControlLabel
        control={<Switch checked={checked} onChange={(e) => handleChange(e.target.checked)} />}
        label="Anyone with the link can view this club's meetings, watchlist, and calendar (read-only)"
      />
      {checked && (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1 }}>
          <TextField
            size="small"
            value={publicUrl}
            slotProps={{ input: { readOnly: true } }}
            sx={{ flexGrow: 1, maxWidth: 480 }}
          />
          <IconButton size="small" onClick={handleCopy} title="Copy link">
            <ContentCopyIcon fontSize="small" />
          </IconButton>
          {copied && (
            <Typography variant="caption" color="success.main">
              Copied!
            </Typography>
          )}
        </Stack>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        Each member still chooses, per club, whether their own reviews and watchlist show up there -- see the checkboxes
        in the Members table below.
      </Typography>
    </Box>
  )
}

function rotationIdsFrom(club: ClubDetail) {
  return [...club.members].sort((a, b) => a.rotationOrder - b.rotationOrder).map((m) => m.memberId)
}

/** A rating option row that can be dragged by its handle to reorder the scale. */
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

function MembersSection({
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
  const orderedMembers = order.flatMap((id) => club.members.filter((m) => m.memberId === id))
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  useEffect(() => {
    setOrder(rotationIdsFrom(club))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rotationIds])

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

function RatingScalesSection({ clubId }: { clubId: string }) {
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
  const orderedOptions = order.flatMap((id) => sortedOptions.filter((o) => o.id === id))
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const [error, setError] = useState<string | null>(null)
  const [newLabel, setNewLabel] = useState('')
  const [newColor, setNewColor] = useState(hueToPastelHex(0))
  const [newEmoji, setNewEmoji] = useState('')

  useEffect(() => {
    setOrder(sortedOptions.map((o) => o.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionIds])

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

function LanguagePreferencesSection({ club, onChange }: { club: ClubDetail; onChange: () => void }) {
  const langKey = `${club.preferredLanguages.join(',')}|${club.ignoredLanguages.join(',')}`
  const [preferred, setPreferred] = useState(club.preferredLanguages)
  const [ignored, setIgnored] = useState(club.ignoredLanguages)
  const [newPreferred, setNewPreferred] = useState('')
  const [newIgnored, setNewIgnored] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setPreferred(club.preferredLanguages)
    setIgnored(club.ignoredLanguages)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [langKey])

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

/** Admin-only, same gating pattern as the other sections here -- previously a top-level tab any member could open
 * and only find out was admin-only after submitting. */
function ImportSection({ club }: { club: ClubDetail }) {
  const { member: me } = useAuth()
  const myMembership = club.members.find((m) => m.memberId === me?.id)
  const isAdmin = myMembership?.role === 'ADMIN'
  const [type, setType] = useState<ImportType>('movies')
  const [files, setFiles] = useState<File[]>([])
  const [mappings, setMappings] = useState<ImportMemberMapping[]>([])
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!isAdmin) return null

  const addMapping = () => setMappings([...mappings, { choiceInitial: '', csvDisplayName: '', memberId: '' }])
  const updateMapping = (index: number, patch: Partial<ImportMemberMapping>) =>
    setMappings(mappings.map((m, i) => (i === index ? { ...m, ...patch } : m)))
  const removeMapping = (index: number) => setMappings(mappings.filter((_, i) => i !== index))

  const handleSubmit = async () => {
    if (files.length === 0) return
    setSubmitting(true)
    setError(null)
    setResult(null)
    try {
      const response = await importApi.run(club.id, type, files, mappings)
      setResult(response)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        Import CSV
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Stack spacing={3} sx={{ maxWidth: 640 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <Select size="small" value={type} onChange={(e) => setType(e.target.value as ImportType)}>
            <MenuItem value="movies">Movies</MenuItem>
            <MenuItem value="series">Series</MenuItem>
            <MenuItem value="reserve">Reserve (watchlist)</MenuItem>
            <MenuItem value="comments">Comments</MenuItem>
          </Select>
          <Button component="label" variant="outlined" startIcon={<UploadFileIcon />}>
            {files.length > 0 ? `${files.length} file(s) selected` : 'Choose CSV file(s)'}
            <input
              type="file"
              accept=".csv"
              multiple
              hidden
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
          </Button>
        </Stack>

        <Box>
          <Typography variant="subtitle2" gutterBottom>
            Member mappings ({'Choice'} initial → member)
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Choice initial</TableCell>
                <TableCell>CSV display name</TableCell>
                <TableCell>Member</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {mappings.map((mapping, index) => (
                <TableRow key={index}>
                  <TableCell>
                    <TextField
                      size="small"
                      variant="standard"
                      value={mapping.choiceInitial}
                      onChange={(e) => updateMapping(index, { choiceInitial: e.target.value })}
                    />
                  </TableCell>
                  <TableCell>
                    <TextField
                      size="small"
                      variant="standard"
                      value={mapping.csvDisplayName}
                      onChange={(e) => updateMapping(index, { csvDisplayName: e.target.value })}
                    />
                  </TableCell>
                  <TableCell>
                    <MemberAutocomplete
                      members={club.members}
                      value={mapping.memberId || null}
                      onChange={(memberId) => updateMapping(index, { memberId: memberId ?? '' })}
                      variant="standard"
                    />
                  </TableCell>
                  <TableCell align="right">
                    <IconButton size="small" onClick={() => removeMapping(index)}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Button size="small" startIcon={<AddIcon />} onClick={addMapping} sx={{ mt: 1 }}>
            Add mapping
          </Button>
        </Box>

        <Button variant="contained" onClick={handleSubmit} disabled={submitting || files.length === 0}>
          Import
        </Button>
      </Stack>

      {result && (
        <Paper sx={{ p: 3, mt: 3, maxWidth: 640 }}>
          <Typography variant="subtitle1" gutterBottom>
            Result
          </Typography>
          <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
            <Chip color="success" label={`Created: ${result.created}`} />
            <Chip color="info" label={`Updated: ${result.updated}`} />
            <Chip color="warning" label={`Skipped: ${result.skipped.length}`} />
            <Chip label={`Warnings: ${result.warnings.length}`} />
          </Stack>
          {result.skipped.length > 0 && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                Skipped rows
              </Typography>
              {result.skipped.map((issue, i) => (
                <Typography variant="body2" key={i}>
                  Row {issue.row}: {issue.reason}
                </Typography>
              ))}
            </Box>
          )}
          {result.warnings.length > 0 && (
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                Warnings
              </Typography>
              {result.warnings.map((issue, i) => (
                <Typography variant="body2" key={i}>
                  Row {issue.row}: {issue.reason}
                </Typography>
              ))}
            </Box>
          )}
        </Paper>
      )}
    </Box>
  )
}
