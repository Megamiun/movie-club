import { canvasToJpeg } from '../../utils/canvas'
import { jpegsToPdf, type PdfPage } from '../../utils/pdf'
import { download, toFileName } from '../../utils/shareImage'
import { drawShareCard } from './renderShareCard'
import type { StoryScene } from './story'

/** Downloads every share image as one PDF, in the order of the story. */
export async function saveStoryPdf(
  scenes: StoryScene[],
  name: string,
  onProgress: (done: number, total: number) => void,
) {
  const shareable = scenes.flatMap(({ share, colors }) => (share ? [{ share, colors }] : []))
  const pages: PdfPage[] = []
  // One at a time: a phone can't hold this many full-size canvases at once.
  for (const { share, colors } of shareable) {
    onProgress(pages.length + 1, shareable.length)
    const canvas = await drawShareCard(share, colors)
    pages.push({ jpeg: await canvasToJpeg(canvas), width: canvas.width, height: canvas.height })
  }
  download(await jpegsToPdf(pages), `${toFileName(name)}.pdf`)
}
