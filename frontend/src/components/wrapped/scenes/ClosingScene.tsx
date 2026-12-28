import { Box, Button, ButtonBase } from '@mui/material'
import { useState } from 'react'
import { Portrait } from '../Portrait'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story, StoryPerson } from '../story'
import { DISPLAY_FONT, u } from '../units'

/** The way out: watch it again, keep it, or open somebody else's or another year's. */
export function ClosingScene({
  story,
  others,
  otherYears,
  onReplay,
  onSave,
  onOpen,
  onOpenYear,
}: {
  story: Story
  others: StoryPerson[]
  otherYears: number[]
  onReplay: () => void
  onSave: (onProgress: (done: number, total: number) => void) => Promise<void>
  onOpen: (memberId: string) => void
  onOpenYear: (year: number) => void
}) {
  const [saving, setSaving] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  const save = async () => {
    // Not a disabled button, because a tap on one would reach the story behind it and leave this scene.
    if (saving) return
    setFailed(false)
    try {
      await onSave((done, total) => setSaving(`Saving ${done} of ${total}`))
    } catch {
      setFailed(true)
    } finally {
      setSaving(null)
    }
  }

  const size = others.length === 1 ? 42 : others.length <= 4 ? 30 : 20

  return (
    <SceneFrame kicker={`That was your ${story.year}`} headline="That's a wrap" headlineSize={16}>
      {others.length > 0 && (
        <>
          <Reveal delay={0.6} sx={{ fontSize: u(4.8), fontWeight: 600 }}>
            Up next
          </Reveal>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: u(6) }}>
            {others.map((person, index) => (
              <Reveal key={person.id} delay={0.8 + index * 0.12}>
                <ButtonBase
                  onClick={() => onOpen(person.id)}
                  sx={{ flexDirection: 'column', gap: u(3), p: u(2), borderRadius: u(4), font: 'inherit' }}
                >
                  <Portrait person={person} size={size} />
                  <Box sx={{ fontSize: u(4.8), fontWeight: 700 }}>{person.firstName}&apos;s Wrapped</Box>
                </ButtonBase>
              </Reveal>
            ))}
          </Box>
        </>
      )}
      {otherYears.length > 0 && (
        <Reveal delay={1} sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: u(3) }}>
          {otherYears.map((year) => (
            <ButtonBase
              key={year}
              onClick={() => onOpenYear(year)}
              aria-label={`${year} Wrapped`}
              sx={{
                px: u(6),
                py: u(2),
                borderRadius: 99,
                bgcolor: 'rgba(255, 255, 255, 0.14)',
                fontFamily: DISPLAY_FONT,
                fontSize: u(7),
                lineHeight: 1.2,
              }}
            >
              {year}
            </ButtonBase>
          ))}
        </Reveal>
      )}
      <Reveal delay={1.1} sx={{ mt: u(4), display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 1 }}>
        <Button variant="contained" onClick={onReplay}>
          Watch again
        </Button>
        <Button variant="contained" color="secondary" onClick={save} aria-busy={saving !== null}>
          {saving ?? (failed ? 'Failed, try again' : 'Save all as PDF')}
        </Button>
      </Reveal>
    </SceneFrame>
  )
}
