import { cn } from 'cn'
import { createTV } from 'tailwind-variants/lite'

const tv = createTV({ twMerge: cn })

export const button = tv({
  base: [
    'inline-flex items-center justify-center gap-2 rounded-md border text-sm leading-[1.3] font-[540] shadow-[0_1px_2px_#0000000b]',
    'unavailable:border-line unavailable:bg-subtle unavailable:text-muted unavailable:shadow-none',
  ],
  variants: {
    tone: {
      default: 'border-control-line bg-surface text-ink',
      dark: 'border-ink bg-ink text-surface',
      accent: 'border-accent-strong/50 bg-accent text-zinc-950 unavailable:border-accent/20 unavailable:bg-accent/15 unavailable:text-muted',
      ghost: 'border-transparent bg-transparent text-muted shadow-none unavailable:border-transparent unavailable:bg-transparent unavailable:text-muted',
    },
    size: {
      default: 'min-h-[39px] px-[15px] py-2',
      icon: 'size-toolbar-control p-0',
      small: 'min-h-[30px] px-3 py-1 text-[13px]',
      nav: [
        'min-h-toolbar-control px-[15px] py-2 min-[320px]:whitespace-nowrap',
        'max-toolbar:px-2.5 max-toolbar:py-1.5 max-toolbar:text-[13px]',
        'max-compact:gap-[5px] max-compact:px-[5px]',
      ],
    },
  },
  defaultVariants: { tone: 'default', size: 'default' },
})

export const iconButton = 'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted pointer-fine:enabled:hover:bg-ink/10 disabled:text-muted/60'
export const toolbarIconButton = cn(iconButton, 'size-toolbar-control')
export const panel = 'flex min-h-0 min-w-0 flex-col bg-surface'
export const panelHeading = 'flex min-h-[54px] flex-none items-center gap-[9px] border-b border-line px-panel-x py-2.5 max-toolbar:min-h-12 [&>svg]:text-muted'
export const panelFooter = 'mt-auto flex min-h-10 flex-none items-center justify-center gap-1.5 border-t border-line px-3.5 py-0.5 text-center font-mono text-[11px]/[1.5] text-muted'
export const panelTitle = 'text-[17px] leading-[1.3] font-semibold tracking-[-.035em]'
export const scrollArea = 'min-h-0 overflow-y-auto'
export const countPill = 'rounded-sm border border-line bg-subtle px-1.5 py-px font-mono text-[11px]/4 text-muted'
export const dialogBackdrop = 'fixed inset-0 z-5 bg-black/55'
export const dialogContent = 'fixed start-1/2 top-1/2 z-6 w-[min(420px,calc(100%_-_36px))] -translate-1/2 rounded-xl border border-line bg-raised text-ink p-[23px] shadow-[0_14px_70px_#0000002b]'
export const dialogTitle = 'flex items-start gap-2 text-[21px] font-semibold tracking-[-.035em]'
export const dialogWarningIcon = 'mt-[.25em] size-5 text-danger'
export const dialogDescription = 'mt-[9px] mb-5 text-[15px]/[1.6] text-muted'
export const menuContent = 'min-w-40 rounded-lg border border-line bg-raised p-1 text-ink shadow-md print:hidden'
export const menuItem = 'flex min-h-9 items-center gap-2 rounded px-2.5 text-sm data-highlighted:bg-accent/10 data-disabled:text-muted'
