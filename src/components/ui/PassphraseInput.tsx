import { PasswordInput, PasswordInputControl, PasswordInputToggle, type PasswordInputOptions } from '@ui-sdk/react/password-input'
import { cn } from 'cn'
import { Eye, EyeOff } from 'lucide-react'
import { iconButton } from './styles'

export function PassphraseInput({ toggleLabel, describedBy, ...props }: PasswordInputOptions & { toggleLabel: string; describedBy?: string }) {
  return <PasswordInput {...props} required className="relative mt-1.5">
    <PasswordInputControl aria-describedby={describedBy}
      className="block w-full rounded-md border border-control-line bg-surface py-2 ps-3 pe-11 text-sm text-ink pointer-coarse:text-[length:max(1rem,16px)]" />
    <PasswordInputToggle aria-label={toggleLabel} className={cn(iconButton, 'absolute inset-y-0 end-1 my-auto')}>
      {({ visible }) => visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
    </PasswordInputToggle>
  </PasswordInput>
}
