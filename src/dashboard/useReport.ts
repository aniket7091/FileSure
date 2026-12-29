import { useEffect, useState } from 'react'
import type { ProcessingResult } from '../domain/model'
import { parseFilingsJson } from '../data/filingsAdapter'
import { processFilings } from '../data/processFilings'

export type UploadedReport = ProcessingResult<unknown> & { file: File, sourceText: string }

export function useReport() {
  const [uploaded, setUploaded] = useState<UploadedReport | null>(null)
  const [result, setResult] = useState<(ProcessingResult<unknown> & { sourceText: string }) | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const path = import.meta.env.VITE_FILINGS_URL || import.meta.env.BASE_URL + 'data/filings.json'
        const response = await fetch(path, { signal: controller.signal, cache: 'no-cache' })
        if (!response.ok) throw new Error('The filings could not be loaded (HTTP ' + response.status + ').')
        const sourceText = await response.text()
        const report = processFilings(parseFilingsJson(sourceText))
        if (!report.data) throw new Error(report.issues.map(i => [i.field, i.message].join(' ')).join(' · '))
        if (!controller.signal.aborted) setResult({ ...report, sourceText })
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load filings.')
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt])
  return { result: uploaded ?? result, file: uploaded?.file, setUploaded, error, retry: () => { setError(''); setAttempt(n => n + 1) } }
}
