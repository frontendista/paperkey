import { FileInputDropzone } from '@ui-sdk/react/file-input'
import { cn } from 'cn'
import { FileX2, Upload } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { codeFileFormat } from '../import'

function dragFeedback(data: DataTransfer) {
  let unknownType = false
  const files = Array.from(data.items).filter(item => item.kind === 'file')
  for (const item of files) {
    // Browsers can hide filenames until drop. A generic MIME type is inconclusive.
    const file = item.getAsFile()
    if (!file && (!item.type || item.type === 'application/octet-stream')) unknownType = true
    else if (!codeFileFormat(file?.name ?? '', item.type)) return 'unsupportedTitle'
  }
  return unknownType || !files.length ? 'dropCheckType' : 'dropTitle'
}

export function CodeFileDropzone({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [feedback, setFeedback] = useState<ReturnType<typeof dragFeedback>>('dropCheckType')
  return <FileInputDropzone className="relative mt-1.5 grid grow"
    onDragEnterCapture={event => setFeedback(dragFeedback(event.dataTransfer))}>
    {({ dragging, dragReject }) => {
      const rejected = dragReject || feedback === 'unsupportedTitle'
      const Icon = rejected ? FileX2 : Upload
      return <>
        {children}
        {dragging && <div role="status" className={cn(
          'pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed bg-surface px-3 text-center',
          rejected ? 'border-error text-error' : 'border-accent-strong text-accent-strong',
        )}>
          <Icon size={24} aria-hidden="true" className="mb-1" />
          <strong className="text-sm font-semibold">{t(rejected ? 'unsupportedTitle' : feedback)}</strong>
          <span className="text-xs text-muted">{t('fileTypes')}</span>
        </div>}
      </>
    }}
  </FileInputDropzone>
}
