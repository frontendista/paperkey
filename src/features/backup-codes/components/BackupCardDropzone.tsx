import { DialogContent } from '@ui-sdk/react/dialog'
import { FileInputDropzone } from '@ui-sdk/react/file-input'
import { cn } from 'cn'
import { FileUp, FileX2 } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { dialogContent } from '../../../components/ui/styles'

type Props = Pick<ComponentProps<typeof DialogContent>, 'initialFocus'> & { children: ReactNode }

export function BackupCardDropzone({ children, initialFocus }: Props) {
  const { t } = useTranslation()
  return <FileInputDropzone>
    {({ dragging, dragReject }) => {
      const Icon = dragReject ? FileX2 : FileUp
      return <DialogContent initialFocus={initialFocus} className={cn(dialogContent, 'p-0')}>
        <div className="max-h-[calc(100dvh_-_2rem_-_2px)] overflow-y-auto p-[23px] max-compact:p-4">{children}</div>
        {dragging && <div role="status" className={cn(
          'pointer-events-none absolute inset-1.5 flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed bg-raised px-4 text-center',
          dragReject ? 'border-error text-error' : 'border-accent-strong text-accent-strong',
        )}>
          <Icon size={32} aria-hidden="true" />
          <strong className="text-base font-semibold">{t(dragReject ? 'backupFileTypeError' : 'backupDropHere')}</strong>
        </div>}
      </DialogContent>
    }}
  </FileInputDropzone>
}
