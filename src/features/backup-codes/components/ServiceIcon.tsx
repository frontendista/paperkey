import { Globe } from 'lucide-react'

export function ServiceIcon({ src }: { src?: string }) {
  return src
    ? <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded bg-white">
        <img src={src} alt="" width={16} height={16} className="size-4 object-contain" draggable={false} />
      </span>
    : <Globe size={20} aria-hidden="true" className="shrink-0 p-0.5 text-muted" />
}
