'use client'

import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import { useLayoutEffect, useRef, useState } from 'react'

interface Props {
  service: string
  identifier: string
  name: string
}

export function AccountName({ service, identifier, name }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const serviceLabel = useRef<HTMLElement>(null)
  const identifierLabel = useRef<HTMLSpanElement>(null)
  const [truncated, setTruncated] = useState(false)

  useLayoutEffect(() => {
    function measure() {
      setTruncated([serviceLabel.current, identifierLabel.current].some(
        label => label !== null && label.scrollWidth > label.clientWidth,
      ))
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(container.current!)
    document.fonts.addEventListener('loadingdone', measure)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', measure)
    }
  }, [service, identifier])

  const label = <span className="grid auto-cols-[minmax(0,max-content)] grid-flow-col items-baseline justify-start gap-x-2">
    <strong ref={serviceLabel} className="truncate text-sm/normal font-[540]">{service}</strong>
    {identifier && <span ref={identifierLabel} className="truncate text-[13px] text-muted">{identifier}</span>}
  </span>

  return <div ref={container} className="min-w-0 flex-1">
    {truncated ? <Tooltip type="label" toggleable>
      <TooltipTrigger className="block min-h-8 w-full rounded-sm text-start">{label}</TooltipTrigger>
      <TooltipContent container={document.body} align="start" sideOffset={5} collisionPadding={8}
        className="z-10 max-h-(--available-height) max-w-[min(24rem,calc(100vw_-_1rem))] overflow-y-auto rounded-md bg-ink px-2.5 py-1.5 text-xs/normal wrap-anywhere text-surface shadow-md print:hidden">
        {name}
      </TooltipContent>
    </Tooltip> : label}
  </div>
}
