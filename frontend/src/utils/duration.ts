export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const remaining = minutes % 60
  return `${hours}h${String(remaining).padStart(2, '0')}m`
}
