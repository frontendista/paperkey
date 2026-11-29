import { Button } from '@ui-sdk/react/button'
import { Command, CommandEmpty, CommandGroup, CommandGroupLabel, CommandInput, CommandItem, CommandItemIcon, CommandList, CommandPage, CommandShortcut, createCommandController } from '@ui-sdk/react/command'
import { DialogClose, DialogTitle } from '@ui-sdk/react/dialog'
import { cn } from 'cn'
import { ArrowLeft, Search, X, type LucideIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LanguageMenuItems } from '../../../components/i18n/LanguageMenuItems'
import { iconButton, menuItem } from '../../../components/ui/styles'

interface SheetAction {
  value: string
  label: string
  icon: LucideIcon
  disabled?: boolean
  shortcut: string
  run?: () => void
}

export interface SheetActionGroup {
  name: 'backup' | 'appearance' | 'actions'
  items: SheetAction[]
}

interface Props {
  groups: SheetActionGroup[]
  startInLanguage: boolean
  onClose: () => void
}

export function SheetCommandPalette({ groups, startInLanguage, onClose }: Props) {
  const { t } = useTranslation()
  const [controller] = useState(createCommandController)
  const [pages, setPages] = useState<string[]>(() => startInLanguage ? ['language'] : [])
  const search = useRef<HTMLInputElement>(null)
  const languagePage = pages.includes('language')
  const title = t(languagePage ? 'language' : 'commandPalette')
  const placeholder = t(languagePage ? 'searchLanguages' : 'searchCommands')

  return <Command controller={controller} pages={pages} onPagesChange={setPages} aria-label={title}
    className="flex max-h-[75dvh] flex-col">
    <div className="flex items-center gap-2 px-3 pt-2">
      {languagePage && <Button aria-label={t('back')} className={iconButton} onClick={() => {
        controller.pop()
        search.current?.focus()
      }}><ArrowLeft size={16} /></Button>}
      <DialogTitle className="flex-1 px-1 text-sm font-semibold">{title}</DialogTitle>
      <DialogClose aria-label={t('close')} className={iconButton}><X size={16} /></DialogClose>
    </div>
    <div className="mx-2.5 mt-1 mb-2 flex items-center gap-2.5 rounded-md border border-control-line bg-surface px-2.5 text-muted focus-within:border-accent-strong focus-within:ring-1 focus-within:ring-accent-strong">
      <Search size={17} aria-hidden="true" />
      <CommandInput ref={search} aria-label={placeholder} placeholder={placeholder}
        className="min-w-0 flex-1 py-2 text-base text-ink placeholder:text-placeholder focus-visible:outline-none" />
    </div>
    <CommandEmpty className="text-sm text-muted data-empty:px-4 data-empty:py-5">{t('noCommands')}</CommandEmpty>
    <CommandList aria-label={title} className="min-h-0 overflow-y-auto border-t border-line p-1">
      <CommandPage>
        {groups.map(({ name, items }) => <CommandGroup key={name}>
          <CommandGroupLabel className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted">{t(name)}</CommandGroupLabel>
          {items.map(({ value, label, icon: Icon, disabled, shortcut, run }) => <CommandItem key={value} value={value} label={label}
            disabled={disabled} shortcut={shortcut} page={value === 'language' ? 'language' : undefined}
            onSelect={value === 'language' ? undefined : () => { onClose(); run?.() }}
            className={cn(menuItem, value === 'delete' && 'text-danger')}>
            <CommandItemIcon><Icon size={16} aria-hidden="true" /></CommandItemIcon>{label}
            <CommandShortcut aria-hidden="true" className="ms-auto shrink-0 text-xs text-muted" />
          </CommandItem>)}
        </CommandGroup>)}
      </CommandPage>
      <CommandPage value="language"><LanguageMenuItems onSelect={onClose} /></CommandPage>
    </CommandList>
  </Command>
}
