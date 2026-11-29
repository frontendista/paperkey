import { ChevronLeft, ChevronRight, FileText, KeyRound, Maximize, PanelLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@ui-sdk/react/dialog'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { button, dialogBackdrop, iconButton, panel, panelHeading, panelTitle, scrollArea } from '../../../components/ui/styles'

function PaperTemplate() {
  const { t } = useTranslation()
  return <div className="relative isolate scheme-only-light text-ink aspect-[210/261] w-[min(270px,77%)]" aria-hidden="true">
    <div className="absolute top-[5px] -right-0.5 -bottom-px left-[3px] -z-1 rotate-5 border border-zinc-300 bg-zinc-50 shadow-[2px_4px_10px_#0000000a]" />
    <div className="flex min-h-full w-full -rotate-3 flex-col border border-zinc-300 bg-white px-[21px] pt-5 pb-[13px] shadow-[0_6px_13px_#00000015]">
      <div className="flex items-center justify-between">
        <span className="grid size-[29px] place-items-center rounded-[5px] border border-accent/25 bg-accent/10 text-accent-strong">
          <KeyRound size={20} />
        </span>
        <span className="font-mono text-[8px] leading-[normal] tracking-[.06em] text-muted uppercase">{t('template')}</span>
      </div>
      <div className="mt-3 mb-2 text-2xl leading-[1.05] font-semibold tracking-[-.055em]">{t('paperTitle')}</div>
      <div className="h-0.5 bg-ink" />
      {['first', 'second'].map(group => <div className="border-b border-line py-3" key={group}>
        <div className={cn('h-[5px] rounded-[1px] bg-zinc-400', group === 'first' ? 'w-[31%]' : 'w-2/5')} />
        <div className="mt-1 mb-[9px] h-[3px] w-[49%] rounded-[1px] bg-zinc-200" />
        <div className="grid grid-cols-2 gap-x-3 gap-y-[3px]">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="flex items-center gap-1.5 font-mono text-[8px] leading-[normal] text-zinc-500">
            <i className="size-1.5 border border-zinc-400" /><span>•••• – ••••</span>
          </div>)}
        </div>
      </div>)}
      <div className="mt-auto flex items-center justify-between pt-3 font-mono text-[8px] leading-[normal] text-muted">
        <span className="h-[9px] w-[34px] bg-[repeating-linear-gradient(90deg,currentColor_0_1px,transparent_1px_3px,currentColor_3px_5px,transparent_5px_7px,currentColor_7px_8px,transparent_8px_10px)]" />
        <span>01 / 01</span>
      </div>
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
  return <section className={cn(panel, 'hidden workspace:flex group-data-[view=preview]/workspace:flex')} aria-labelledby="sheet-title">
    <header className={panelHeading}>
      <PanelLeft size={18} /><h2 id="sheet-title" className={panelTitle}>{t('preview')}</h2>
      <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs leading-[normal] text-muted"><FileText size={13} />{t('paper')}</span>
      {children && <Dialog>
        <DialogTrigger className={iconButton} aria-label={t('expand')} title={t('expand')}><Maximize size={16} /></DialogTrigger>
        <DialogBackdrop className={dialogBackdrop} />
        <DialogContent className="fixed inset-[4vh_auto_auto_50%] z-6 max-h-[92dvh] w-[min(94vw,800px)] -translate-x-1/2 overflow-auto rounded-[10px] border border-line bg-raised text-ink shadow-[0_12px_50px_#0000002b]">
          <div className="sticky top-0 left-0 flex min-w-full items-center justify-between border-b border-line bg-raised text-ink px-4 py-2.5">
            <DialogTitle className={panelTitle}>{t('preview')}</DialogTitle>
            <DialogClose className={button({ size: 'small' })}>{t('close')}</DialogClose>
          </div>
          <div className="min-w-[595px]">{children}</div>
        </DialogContent>
      </Dialog>}
    </header>
    <div
      className={cn(scrollArea,
        'flex flex-1 flex-col items-center justify-center-safe gap-[23px] px-[18px] py-6 [container-type:size] *:flex-none',
        'bg-preview bg-[radial-gradient(var(--color-grid-dot)_0.75px,transparent_.85px)] bg-size-[8px_8px]',
      )}
      role="group" aria-labelledby="sheet-title" tabIndex={0}
    >
      {children
        ? <div className="w-[min(100%,max(240px,calc((100cqh_-_2px)*210/297)))] border border-zinc-300 bg-white shadow-[0_2px_8px_#00000020]">{children}</div>
        : <><PaperTemplate /><p className="bg-preview px-1.5 text-[13px] font-[450] text-muted">{t('previewEmpty')}</p></>}
    </div>
    <footer className="flex min-h-10 flex-none items-center justify-between gap-2 border-t border-line px-3.5 py-[9px] font-mono text-[11px] leading-[1.5] text-muted">
      <div className="inline-flex items-center gap-1.5">
        <span>{t('accountCount', { count: accountCount })}</span><span className="text-muted">·</span><span>{t('codeCount', { count: codeCount })}</span>
      </div>
      {pageCount > 0 && <div className="inline-flex items-center gap-1.5">
        {pageCount > 1 && <Button aria-label={t('previous')} disabled={pageIndex === 0} onClick={() => setPage(pageIndex - 1)} className={iconButton}><ChevronLeft size={15} /></Button>}
        <span>{t('page', { current: pageIndex + 1, total: pageCount })}</span>
        {pageCount > 1 && <Button aria-label={t('next')} disabled={pageIndex + 1 === pageCount} onClick={() => setPage(pageIndex + 1)} className={iconButton}><ChevronRight size={15} /></Button>}
      </div>}
      {!pageCount && <span>210 × 297 mm</span>}
    </footer>
  </section>
}
