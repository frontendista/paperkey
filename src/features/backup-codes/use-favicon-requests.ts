import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { fetchCustomFavicon } from './custom-favicon'
import type { Account, SheetState } from './types'

export function useFaviconRequests(accounts: Account[], setState: Dispatch<SetStateAction<SheetState>>) {
  const pending = useRef(new Map<string, AbortController>()).current

  function cancelAll() {
    for (const request of pending.values()) request.abort()
    pending.clear()
  }

  useEffect(() => cancelAll, [pending, setState])
  useEffect(() => {
    for (const [host, request] of pending) {
      if (!accounts.some(account => account.website === host && !account.favicon)) {
        request.abort()
        pending.delete(host)
      }
    }
  }, [accounts, pending])

  async function load(host: string) {
    if (!navigator.onLine || pending.has(host)) return
    const request = new AbortController()
    pending.set(host, request)
    try {
      const favicon = await fetchCustomFavicon(host, request.signal)
      if (!favicon || request.signal.aborted) return
      setState(current => {
        const needsIcon = (account: Account) => account.website === host && !account.favicon
        if (!current.accounts.some(needsIcon)) return current
        return { ...current, accounts: current.accounts.map(account => needsIcon(account) ? { ...account, favicon } : account) }
      })
    } finally {
      if (pending.get(host) === request) pending.delete(host)
    }
  }

  return { load, cancelAll }
}
