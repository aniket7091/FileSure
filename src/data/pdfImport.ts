/// <reference types="vite/client" />
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { pdfRows } from './pdfRows'

GlobalWorkerOptions.workerSrc = workerUrl

export async function extractPdf(file: File) {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: true })
  const lines: string[] = []
  try {
    const pdf = await task.promise
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber)
      const { items } = await page.getTextContent()
      const parts = items.flatMap(item => 'str' in item && item.str.trim()
        ? [{ x: item.transform[4], y: item.transform[5], right: item.transform[4] + item.width, text: item.str }] : [])
      parts.sort((a,b) => b.y - a.y)
      let group: typeof parts = []
      const flush = () => {
        if (!group.length) return
        // Font changes and ligatures can split one word into several text runs.
        const line = group.sort((a,b) => a.x-b.x).map((part, i) => {
          const separator = i && part.x - group[i-1].right > 0.8 ? ' ' : ''
          return separator + part.text
        }).join('')
        lines.push(line.normalize('NFKC').trim().replace(/\s+/g, ' '))
        group = []
      }
      for (const part of parts) {
        if (group.length && Math.abs(group[0].y - part.y) > 2) flush()
        group.push(part)
      }
      flush()
      lines.push('')
      page.cleanup()
    }
  } finally {
    await task.destroy()
  }
  return pdfRows(lines)
}
