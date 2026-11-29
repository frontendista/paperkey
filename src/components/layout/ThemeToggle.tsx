import { Toggle } from '@ui-sdk/react/toggle'
import { Moon, Sun } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ButtonTooltip } from '../ui/ButtonTooltip'
import { toolbarIconButton } from '../ui/styles'

const storageKey = 'backup-code-printer.theme'

function readDarkTheme() {
  try {
    return localStorage.getItem(storageKey) !== 'light'
  } catch {
    return document.documentElement.dataset.theme !== 'light'
  }
}

export function ThemeToggle() {
  const { t } = useTranslation()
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

  function changeTheme(pressed: boolean) {
    setDark(pressed)
    try {
      localStorage.setItem(storageKey, pressed ? 'dark' : 'light')
    } catch {
      // The toggle still works for this tab when storage is blocked.
    }
  }

  const Icon = dark ? Sun : Moon
  return <ButtonTooltip text={t(dark ? 'useLightTheme' : 'useDarkTheme')}>
    <Toggle aria-label={t('darkTheme')} pressed={dark} onPressedChange={changeTheme} className={toolbarIconButton}>
      <Icon size={17} aria-hidden="true" />
    </Toggle>
  </ButtonTooltip>
}
