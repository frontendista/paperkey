import type { ReactNode } from 'react'

const shapes = {
  printer: <><path d="M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v7H7z" /><path d="M16 11h1" /></>,
  shield: <><path d="m12 3 8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6z" /><path d="m8.5 11.8 2.3 2.3 4.7-4.7" /></>,
  lock: <><rect x="5.5" y="10" width="13" height="10" rx="2" /><path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3M12 14v2" /></>,
  download: <><path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4" /></>,
  upload: <><path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  account: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M5.5 16a3.5 3.5 0 0 1 7 0M15 9h3m-3 4h3" /></>,
  stack: <><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4.5 9 5 9-5" /></>,
  sheet: <><path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h6" /></>,
  inspect: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M8.5 4v16" /></>,
  paste: <><rect x="5" y="5" width="14" height="16" rx="2" /><rect x="9" y="3" width="6" height="4" rx="1" /><path d="M9 12h6m-6 4h5" /></>,
  pencil: <><path d="m14.5 5.5 4 4M4 20l4.7-1 12-12a1.5 1.5 0 0 0 0-2.1l-1.6-1.6a1.5 1.5 0 0 0-2.1 0l-12 12L4 20Z" /></>,
  trash: <><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7" /></>,
  left: <path d="m14 6-6 6 6 6" />,
  right: <path d="m10 6 6 6-6 6" />,
  check: <path d="m4 12 5 5L20 6" />,
  globe: <><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></>,
  key: <><circle cx="8" cy="10" r="4.5" /><path d="m12 12 8 8 2-2-2-2 1-1-2-2-1 1-4-4" /></>,
} satisfies Record<string, ReactNode>

export function Icon({ name, size = 18 }: { name: keyof typeof shapes; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{shapes[name]}</svg>
}
