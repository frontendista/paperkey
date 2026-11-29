import { useEffect, useLayoutEffect, useState } from 'react'

const storageKey = 'backup-code-printer.theme'

function readDarkTheme() {
  try {
    return localStorage.getItem(storageKey) !== 'light'
  } catch {
    return document.documentElement.dataset.theme !== 'light'
  }
}

export function useDarkTheme() {
  const [dark, setDark] = useState(readDarkTheme)

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (meta) meta.content = dark ? '#111111' : '#ffffff'
  }, [dark])

  useEffect(() => {
    function synchronize(event: StorageEvent) {
      if ((event.key === storageKey || event.key === null) && event.storageArea === localStorage) {
        setDark(readDarkTheme())
      }
    }
    window.addEventListener('storage', synchronize)
    setDark(readDarkTheme())
    return () => window.removeEventListener('storage', synchronize)
  }, [])

  function changeTheme(dark: boolean) {
    setDark(dark)
    try {
      localStorage.setItem(storageKey, dark ? 'dark' : 'light')
    } catch {
      // The setting still works for this tab when storage is blocked.
    }
  }

  return { dark, changeTheme }
}
