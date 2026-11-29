import { cn } from 'cn'
import { createTV } from 'tailwind-variants/lite'

const tv = createTV({ twMerge: cn })

export const button = tv({
  base: [
    'inline-flex items-center justify-center gap-2 rounded-md border text-sm leading-[1.3] font-[540] shadow-[0_1px_2px_#1f28100b]',
    'unavailable:border-line unavailable:bg-zinc-100 unavailable:text-zinc-500 unavailable:shadow-none',
  ],
  variants: {
    tone: {
      default: 'border-zinc-300 bg-white text-ink',
      dark: 'border-ink bg-ink text-white',
      accent: 'border-accent-strong/50 bg-accent text-zinc-950 unavailable:border-accent/20 unavailable:bg-accent/15 unavailable:text-zinc-600',
      ghost: 'border-transparent bg-transparent text-muted shadow-none unavailable:border-transparent unavailable:bg-transparent unavailable:text-[#81887c]',
    },
    size: {
      default: 'min-h-[39px] px-[15px] py-2',
      icon: 'size-[39px] p-0 max-toolbar:size-[35px]',
      small: 'min-h-[30px] px-3 py-1 text-[13px]',
      nav: [
        'min-h-[39px] px-[15px] py-2 min-[320px]:whitespace-nowrap',
        'max-toolbar:min-h-[35px] max-toolbar:px-2.5 max-toolbar:py-1.5 max-toolbar:text-[13px]',
        'max-compact:gap-[5px] max-compact:px-[5px]',
      ],
    },
  },
  defaultVariants: { tone: 'default', size: 'default' },
})

export const iconButton = 'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted pointer-fine:enabled:hover:bg-zinc-100 disabled:text-[#9a9e98]'
export const panel = 'flex min-h-0 min-w-0 flex-col bg-white'
export const panelHeading = 'flex min-h-[54px] flex-none items-center gap-[9px] border-b border-line px-panel-x py-2.5 max-toolbar:min-h-12 [&>svg]:text-muted'
export const panelTitle = 'text-[17px] leading-[1.3] font-semibold tracking-[-.035em]'
export const scrollArea = 'min-h-0 overflow-y-auto overscroll-contain'
export const countPill = 'rounded-sm border border-[#e1e4dd] bg-[#f6f7f4] px-1.5 py-px font-mono text-[11px]/4 text-muted'
export const dialogBackdrop = 'fixed inset-0 z-5 bg-[#131a105e]'
export const dialogContent = 'fixed start-1/2 top-1/2 z-6 w-[min(420px,calc(100%_-_36px))] -translate-1/2 rounded-xl border border-line bg-white p-[23px] shadow-[0_14px_70px_#17240c2b]'
export const dialogTitle = 'text-[21px] font-semibold tracking-[-.035em]'
export const dialogDescription = 'mt-[9px] mb-5 text-[15px]/[1.6] text-muted'
