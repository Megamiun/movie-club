/** Keeps every loaded image alive, so the browser can show it again at once. */
const images = new Map<string, Promise<unknown>>()

/** Resolves once [url] is ready to be drawn, or has failed to load. A failed one is tried again next time. */
export function cacheImage(url: string): Promise<unknown> {
  const known = images.get(url)
  if (known) return known

  const image = new Image()
  image.src = url
  const loading = image.decode().then(
    () => image,
    () => images.delete(url),
  )
  images.set(url, loading)
  return loading
}
