/** Falls back to bare "E#" while `seasonNumber` is still loading (see `useSeasonNumbers`) rather than blocking
 * the row on it. `seasonDigits`/`episodeDigits`, when known, zero-pad each half so codes line up (e.g. `S03E07`). */
export function episodeCode(
  seasonNumber: number | undefined,
  episodeNumber: number,
  seasonDigits?: number,
  episodeDigits?: number,
): string {
  const e = episodeDigits ? String(episodeNumber).padStart(episodeDigits, '0') : String(episodeNumber)
  if (seasonNumber === undefined) return `E${e}`
  const s = seasonDigits ? String(seasonNumber).padStart(seasonDigits, '0') : String(seasonNumber)
  return `S${s}E${e}`
}
