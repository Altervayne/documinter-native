import type { ButtonHTMLAttributes } from 'react'
import { clsx } from '../lib/clsx'

// `band` and `band-active` sit on the title bar's band: a ghost there, and a toggle that is on.
type Variant = 'default' | 'primary' | 'ghost' | 'danger' | 'band' | 'band-active'
type Size    = 'sm' | 'md' | 'icon'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
   variant?: Variant
   size?: Size
}

export function Button({ variant = 'default', size = 'md', className, children, ...props }: ButtonProps) {
   return (
      <button
         {...props}
         className={clsx(
            'inline-flex items-center justify-center rounded-lg border font-sans cursor-pointer whitespace-nowrap transition-colors',
            size === 'md'   && 'gap-1.5 px-3 py-1.5 text-sm font-medium',
            size === 'sm'   && 'gap-1.5 px-2.5 py-1 text-xs font-medium',
            size === 'icon' && 'p-1.5',
            // The hover is an opaque fill, not a tint over what is behind it, so a button on a document page stays
            // readable.
            variant === 'default' && 'bg-control border-border text-text hover:bg-hover',
            variant === 'primary' && 'bg-accent-fill border-accent-fill text-on-accent font-semibold hover:brightness-110',
            variant === 'ghost'   && 'bg-transparent border-transparent text-muted hover:text-text hover:bg-hover',
            variant === 'danger'  && 'bg-transparent border-transparent text-red hover:bg-red/10 hover:border-red/20',
            variant === 'band'    && 'bg-transparent border-transparent text-band-muted enabled:hover:text-band-text enabled:hover:bg-band-hover disabled:opacity-45 disabled:cursor-not-allowed',
            variant === 'band-active' && 'bg-band-hover border-band-border text-band-text',
            className,
         )}
      >
         {children}
      </button>
   )
}
