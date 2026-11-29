import type { ReactNode } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@ui-sdk/react/dialog'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/ui/Icon'

function PaperTemplate() {
  const { t } = useTranslation()
  return <div className="template-stack" aria-hidden="true">
    <div className="template-paper">
      <div className="template-top"><span className="template-mark"><Icon name="key" size={20} /></span><span className="template-tag">{t('template')}</span></div>
      <div className="template-title">{t('paperTitle')}</div>
      <div className="template-rule" />
      {['first', 'second'].map(group => <div className="template-group" key={group}>
        <div className="template-group-name" /><div className="template-identifier" />
        <div className="template-codes">{Array.from({length: 6}, (_, i) =>
          <div className="template-code" key={i}><i /><span>•••• – ••••</span></div>)}</div>
      </div>)}
      <div className="template-bottom"><span className="barcode" /><span>01 / 01</span></div>
    </div>
  </div>
}

interface Props {
  children?: ReactNode
  accountCount: number
  codeCount: number
  pageCount: number
  pageIndex: number
  setPage: (index: number) => void
}

export function SheetPanel({ children, accountCount, codeCount, pageCount, pageIndex, setPage }: Props) {
  const { t } = useTranslation()
  return <section className="panel sheet-panel" aria-labelledby="sheet-title">
    <header className="panel-heading"><Icon name="inspect" /><h2 id="sheet-title">{t('preview')}</h2><span className="paper-format"><Icon name="sheet" size={13} />{t('paper')}</span>
      {children && <Dialog>
        <DialogTrigger className="icon-button" aria-label={t('expand')} title={t('expand')}><Icon name="expand" size={16} /></DialogTrigger>
        <DialogBackdrop className="dialog-backdrop" />
        <DialogContent className="preview-dialog">
          <div className="zoom-bar"><DialogTitle>{t('preview')}</DialogTitle><DialogClose className="btn btn-small">{t('close')}</DialogClose></div>
          <div className="zoom-paper">{children}</div>
        </DialogContent>
      </Dialog>}
    </header>
    <div className="sheet-canvas" role="group" aria-labelledby="sheet-title" tabIndex={0}>
      {children ? <div className="live-paper">{children}</div> : <><PaperTemplate /><p className="preview-caption">{t('previewEmpty')}</p></>}
    </div>
    <footer className="preview-footer">
      <div className="sheet-stats"><span>{t('accountCount', {count: accountCount})}</span><span className="count-dot">·</span><span>{t('codeCount', {count: codeCount})}</span></div>
      {pageCount > 0 && <div className="page-controls">
        {pageCount > 1 && <Button aria-label={t('previous')} disabled={pageIndex === 0} onClick={() => setPage(pageIndex - 1)} className="icon-button"><Icon name="left" size={15} /></Button>}
        <span>{t('page', {current: pageIndex + 1, total: pageCount})}</span>
        {pageCount > 1 && <Button aria-label={t('next')} disabled={pageIndex + 1 === pageCount} onClick={() => setPage(pageIndex + 1)} className="icon-button"><Icon name="right" size={15} /></Button>}
      </div>}
      {!pageCount && <span className="sheet-dimensions">210 × 297 mm</span>}
    </footer>
  </section>
}
