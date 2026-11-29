import { cn } from 'cn'
import { Printer } from 'lucide-react'

export function Brand({ inToolbar = false }: { inToolbar?: boolean }) {
  return <h1 className={cn('flex items-center gap-2.5 text-[22px] font-[650] tracking-[-.065em]', inToolbar && 'max-compact:text-[19px]')}>
    <span className={cn('grid size-[34px] place-items-center rounded-lg border border-line bg-[#171717] text-accent',
      inToolbar && 'max-compact:size-[29px] max-[20rem]:hidden')}>
      <Printer size={23} aria-hidden="true" />
    </span>
    Paperkey
  </h1>
}
