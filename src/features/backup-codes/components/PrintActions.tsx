import { Button } from '@ui-sdk/react/button'
import { Menu, MenuContent, MenuItem, MenuItemIcon, MenuTrigger } from '@ui-sdk/react/menu'
import { ChevronDown, Download, Printer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { button } from '../../../components/ui/styles'

interface Props {
  disabled: boolean
  onDownload: () => Promise<void>
}

export function PrintActions({ disabled, onDownload }: Props) {
  const { t } = useTranslation()
  return <div className="inline-flex items-stretch rounded-md shadow-xs">
    <Button
      className={button({ tone: 'accent', size: 'nav', class: 'rounded-e-none px-4 shadow-none focus-visible:z-1' })}
      disabled={disabled} onClick={() => window.print()}
    >
      <Printer size={16} />{t('print')}
    </Button>
    <Menu pendingAnnouncement={t('downloading')}>
      <MenuTrigger
        className={button({ tone: 'accent', size: 'nav', class: 'w-9 rounded-s-none border-s-0 px-0 shadow-none aria-expanded:brightness-95 focus-visible:z-1' })}
        disabled={disabled} aria-label={t('morePrintOptions')} title={t('morePrintOptions')}
      >
        <ChevronDown size={16} />
      </MenuTrigger>
      <MenuContent align="end" sideOffset={6} className="min-w-40 rounded-lg border border-line bg-white p-1 text-ink shadow-md print:hidden">
        <MenuItem value="download-pdf" disabled={disabled} onSelect={onDownload}
          className="group flex min-h-9 cursor-pointer items-center gap-2 rounded px-2.5 text-sm data-highlighted:bg-[#f1f4ed] data-pending:cursor-progress">
          <MenuItemIcon><Download size={16} /></MenuItemIcon>
          <span className="group-data-pending:hidden">{t('download')}</span>
          <span className="hidden group-data-pending:inline">{t('downloading')}</span>
        </MenuItem>
      </MenuContent>
    </Menu>
  </div>
}
