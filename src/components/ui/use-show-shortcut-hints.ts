import { useSyncExternalStore } from 'react'

const desktop = window.matchMedia('(min-width: 56rem) and (hover: hover) and (pointer: fine)')

function subscribe(onChange: () => void) {
  desktop.addEventListener('change', onChange)
  return () => desktop.removeEventListener('change', onChange)
}

export function useShowShortcutHints() {
  return useSyncExternalStore(subscribe, () => desktop.matches)
}
