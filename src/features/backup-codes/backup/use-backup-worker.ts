import { useCallback, useLayoutEffect, useRef } from 'react'
import type { BackupRequest, BackupResult } from './backup.worker'

export function useBackupWorker() {
  const current = useRef<Worker | null>(null)
  const cancel = useCallback(() => {
    current.current?.terminate()
    current.current = null
  }, [])
  useLayoutEffect(() => cancel, [cancel])

  function run(request: BackupRequest, receive: (result: BackupResult) => void) {
    if (current.current) return
    try {
      const job = new Worker(new URL('./backup.worker.ts', import.meta.url), { type: 'module' })
      current.current = job
      function finish(result: BackupResult) {
        if (current.current !== job) return
        cancel()
        receive(result)
      }
      job.onerror = job.onmessageerror = () => finish({ action: 'error', error: 'backupFailed' })
      job.onmessage = ({ data }: MessageEvent<BackupResult>) => finish(data)
      job.postMessage(request)
    } catch {
      cancel()
      receive({ action: 'error', error: 'backupFailed' })
    }
  }

  return { run, cancel }
}
