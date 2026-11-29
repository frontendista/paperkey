import { createPortal } from 'react-dom'
import { boxSize, faviconSize, paper, rightToLeft, styles, wording } from './paper'
import type { PaperItem, SheetPage } from './paper'
import './paper.css'

function Mark({ item }: { item: PaperItem }) {
  if (item.kind === 'favicon') return <image aria-hidden="true" href={item.src} x={item.x} y={item.y} width={faviconSize} height={faviconSize} />
  if (item.kind === 'line') return <line x1={item.x} y1={item.y} x2={item.x2} y2={item.y2}
    stroke={item.color} strokeWidth={item.stroke} strokeDasharray={item.dash?.join(' ')} />
  if (item.kind === 'checkbox') return <rect x={item.x} y={item.y} width={boxSize} height={boxSize} fill="none" stroke="#69736b" strokeWidth="0.8" />
  const { family, size, weight, ink } = styles[item.style]
  const rtl = rightToLeft(item.text)
  return (
    <text className="whitespace-pre" x={item.x} y={item.y} fontSize={size} fontFamily={family} fontWeight={weight}
      fill={ink} direction={rtl ? 'rtl' : 'ltr'} textAnchor={rtl ? 'end' : 'start'}
      textLength={item.width || undefined} lengthAdjust="spacingAndGlyphs" xmlSpace="preserve"
    >{item.text}</text>
  )
}

export function SheetPreview({ page }: { page: SheetPage }) {
  const labels = wording[page.language]
  return (
    <svg
      className="block aspect-[210/297] h-auto w-full scheme-only-light bg-white tracking-[normal] [font-feature-settings:'calt'_0,'liga'_0] [font-variant-ligatures:none] print:h-[297mm] print:w-[210mm] print:break-inside-avoid print:not-first:break-before-page"
      data-agent-secret viewBox={`0 0 ${paper.width} ${paper.height}`}
      lang={page.language} role="group" aria-label={`${page.title}, ${labels.page} ${page.number} / ${page.total}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      {page.items.map((item, index) => <Mark key={index} item={item} />)}
    </svg>
  )
}

export function PrintDocument({ pages }: { pages: SheetPage[] }) {
  if (pages.length === 0) return null
  return createPortal(
    <div data-print-document className="hidden print:block print:[-webkit-print-color-adjust:exact] print:[print-color-adjust:exact]">
      {pages.map(page => <SheetPreview key={page.number} page={page} />)}
    </div>,
    document.body,
  )
}
