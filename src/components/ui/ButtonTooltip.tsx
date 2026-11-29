import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import type { ReactElement } from 'react'

export function ButtonTooltip({ text, children }: { text?: string; children: ReactElement<{ 'aria-label'?: string }> }) {
  if (!text) return children

  return <Tooltip type={text === children.props['aria-label'] ? 'label' : undefined}>
    <TooltipTrigger render={children} />
    <TooltipContent data-agent-hidden side="bottom" sideOffset={6}
      className="rounded-md bg-ink px-2.5 py-1.5 text-xs font-medium text-surface shadow-sm transition-opacity duration-150 ease-press data-starting-style:opacity-0 data-ending-style:opacity-0 data-instant:transition-none print:hidden">
      {text}
    </TooltipContent>
  </Tooltip>
}
