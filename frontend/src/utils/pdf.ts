export interface PdfPage {
  jpeg: Blob
  width: number
  height: number
}

/** A PDF with one full-page picture per page. PDF stores JPEG data as it is, so this only writes the structure around it. */
export async function jpegsToPdf(pages: PdfPage[]): Promise<Blob> {
  const encoder = new TextEncoder()
  const parts: BlobPart[] = []
  const offsets: number[] = []
  let length = 0

  const write = (part: string | Blob) => {
    const data = typeof part === 'string' ? encoder.encode(part) : part
    parts.push(data)
    length += data instanceof Blob ? data.size : data.byteLength
  }
  const writeObject = (...body: (string | Blob)[]) => {
    offsets.push(length)
    write(`${offsets.length} 0 obj\n`)
    body.forEach(write)
    write('\nendobj\n')
  }
  // Objects 1 and 2 are the catalog and the page list. Each page then takes three.
  const pageId = (index: number) => 3 + index * 3

  write('%PDF-1.4\n')
  writeObject('<< /Type /Catalog /Pages 2 0 R >>')
  writeObject(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${pageId(index)} 0 R`).join(' ')}] >>`,
  )
  pages.forEach(({ jpeg, width, height }, index) => {
    const id = pageId(index)
    const drawing = `q ${width} 0 0 ${height} 0 0 cm /Im Do Q`
    writeObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents ${id + 1} 0 R `,
      `/Resources << /XObject << /Im ${id + 2} 0 R >> >> >>`,
    )
    writeObject(`<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`)
    writeObject(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB `,
      `/BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`,
      jpeg,
      '\nendstream',
    )
  })

  const xref = length
  const entries = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  write(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${entries}`)
  write(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}
