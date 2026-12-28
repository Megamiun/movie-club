/** Hands [blob] to the OS share sheet where files can be shared (phones), or downloads it. */
export async function shareImage(blob: Blob, name: string, title: string): Promise<void> {
  const filename = `${toFileName(name)}.png`
  const file = new File([blob], filename, { type: 'image/png' })

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      // Fall through to a plain download instead of leaving the member with nothing.
    }
  }

  download(blob, filename)
}

export const toFileName = (name: string) => name.replace(/[^a-z0-9]+/gi, '-')

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
