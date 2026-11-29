import { Field, FieldLabel } from '@ui-sdk/react/field'
import { FileInput, FileInputTrigger } from '@ui-sdk/react/file-input'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { button } from '../../../components/ui/styles'

interface Props {
  files: File[]
  busy: boolean
  onChange: (files: File[]) => void
  onReject: () => void
}

export function BackupFileInput({ files, busy, onChange, onReject, children }: Props & { children: ReactNode }) {
  const { t } = useTranslation()
  return <FileInput aria-label={t('backupFileLabel')} data-agent-secret accept=".paperkey" value={files}
    disabled={busy} onValueChange={(next, details) => {
      if (!details.rejected.length) onChange(next)
    }} onReject={onReject} announcement={() => null}>
    {children}
  </FileInput>
}

export function BackupFileField(props: Props) {
  const { t } = useTranslation()
  const file = props.files[0]
  return <Field className="grid min-w-0 grid-cols-1 gap-1.5">
    <FieldLabel className="text-sm font-medium">{t('backupFileLabel')}</FieldLabel>
    <BackupFileInput {...props}>
      <FileInputTrigger className={button({ class: 'w-full min-w-0' })}>
        {file && <Check size={16} className="shrink-0" aria-hidden="true" />}
        <span className="truncate" title={file?.name} aria-live="polite" data-agent-hidden={file ? true : undefined}>
          {file?.name ?? t('backupFile')}
        </span>
      </FileInputTrigger>
    </BackupFileInput>
  </Field>
}
