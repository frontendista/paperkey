import { useCallback, useLayoutEffect, useState, type ReactNode } from 'react'
import {
  Autocomplete, AutocompleteContent, AutocompleteEmpty, AutocompleteItem, AutocompleteItemIcon,
  createAutocompleteController, type AutocompleteController,
} from '@ui-sdk/react/autocomplete'
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual'
import { useTranslation } from 'react-i18next'
import { serviceSuggestions } from '../services'
import { ServiceIcon } from './ServiceIcon'

type Suggestions = ReturnType<typeof serviceSuggestions>
type Highlight = { value: string; index: number; reveal: boolean } | null
const edgePadding = 4

function SuggestionRows({ items, list, query, highlight, controller }: {
  items: Suggestions
  list: HTMLDivElement | null
  query: string
  highlight: Highlight
  controller: AutocompleteController
}) {
  const activeIndex = highlight && items[highlight.index]?.value === highlight.value ? highlight.index : -1
  const rows = useVirtualizer<HTMLDivElement, HTMLDivElement>({
    count: items.length,
    getScrollElement: () => list,
    estimateSize: () => 32,
    getItemKey: useCallback((index: number) => items[index].value, [items]),
    overscan: 3,
    paddingStart: edgePadding,
    paddingEnd: edgePadding,
    scrollPaddingStart: edgePadding,
    scrollPaddingEnd: edgePadding,
    rangeExtractor: useCallback((range: Range) => {
      const indices = defaultRangeExtractor(range)
      // Keep aria-activedescendant valid when the user scrolls past the highlighted option.
      if (activeIndex >= 0 && !indices.includes(activeIndex)) return [...indices, activeIndex].sort((a, b) => a - b)
      return indices
    }, [activeIndex]),
  })

  const firstValue = items[0]?.value
  useLayoutEffect(() => {
    if (list && firstValue && controller.getHighlighted() === null) controller.highlight(firstValue)
  }, [list, firstValue, controller, query])
  useLayoutEffect(() => { rows.scrollToOffset(0) }, [query, rows])
  useLayoutEffect(() => {
    if (highlight?.reveal && activeIndex >= 0) rows.scrollToIndex(activeIndex, { align: 'auto' })
  }, [highlight, activeIndex, rows])

  return <div className="relative" style={{ height: rows.getTotalSize() }}>
    {rows.getVirtualItems().map(row => {
      const item = items[row.index]
      return <AutocompleteItem key={item.value} value={item.value} label={item.label} index={row.index}
        aria-label={item.label} aria-description={item.domain}
        data-index={row.index} ref={rows.measureElement} style={{ top: row.start }}
        className="absolute inset-x-0 flex min-h-8 items-center gap-2 rounded px-2 py-1 text-sm data-highlighted:bg-accent/10">
        <AutocompleteItemIcon><ServiceIcon src={item.favicon} /></AutocompleteItemIcon>
        <span className="min-w-0 flex-1 truncate" title={item.label}>{item.label}</span>
        <span className="max-w-[65%] shrink-0 truncate text-end font-mono text-xs text-muted" title={item.domain}>{item.domain}</span>
      </AutocompleteItem>
    })}
  </div>
}

export function ServiceSuggestions({ value, onValueChange, children }: {
  value: string
  onValueChange: (value: string) => void
  children: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const items = serviceSuggestions(i18n.resolvedLanguage)
  const [controller] = useState(createAutocompleteController)
  const [list, setList] = useState<HTMLDivElement | null>(null)
  const [highlight, setHighlight] = useState<Highlight>(null)

  return <Autocomplete name="service" required autoHighlight controller={controller} value={value} items={items} onValueChange={onValueChange}
    onOpenChange={open => { if (!open) setHighlight(null) }}
    onHighlight={(name, { index, event }) => setHighlight(name ? { value: name, index, reveal: !event || event.type === 'keydown' } : null)}
    announcement={event => event.type === 'results' ? t('serviceMatches', { count: event.count }) : null}>
    {children}
    <AutocompleteContent ref={setList} align="start" sideOffset={4} collisionPadding={8}
      className="max-h-[min(15rem,var(--available-height))] w-(--anchor-width) overflow-x-hidden overflow-y-auto overscroll-y-none scroll-py-1 rounded-md border border-line bg-raised px-1 text-ink shadow-md print:hidden">
      {state => <>
        <AutocompleteEmpty className="hidden px-2 py-2.5 text-sm text-muted data-empty:block">{t('customServiceHint')}</AutocompleteEmpty>
        {state.items.length > 0 && <SuggestionRows items={state.items as Suggestions}
          list={list} query={value} highlight={highlight} controller={controller} />}
      </>}
    </AutocompleteContent>
  </Autocomplete>
}
