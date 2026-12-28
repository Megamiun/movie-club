/** Rating option colors range from pale pastels to solid/dark hues, so pick white/dark text by relative luminance
 * rather than a single hardcoded choice. */
export function contrastTextColor(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.6 ? 'rgba(0, 0, 0, 0.87)' : '#fff'
}

/** `amount` 0 gives `from`, 1 gives `to`. */
export function mixColors(from: string, to: string, amount: number): string {
  const channel = (start: number) => {
    const [a, b] = [from, to].map((hex) => parseInt(hex.slice(start, start + 2), 16))
    return Math.round(a + (b - a) * amount)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${channel(1)}${channel(3)}${channel(5)}`
}
