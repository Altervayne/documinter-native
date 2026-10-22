// -- Library Imports --
import { clsx } from './clsx'
import { ONE_LINE_LEADING } from './oneLineText'

/** The classes every control of the band's first row shares: a 28 px box, sans 13 medium, no outline, the hover
 *  fill (also while `data-on` is set). `iconOnly` makes the box square. Kept apart from the components so both the
 *  button and the menu trigger can wear it. */
export function bandControlClassName(iconOnly: boolean): string {
   return clsx(
      'group shrink-0 h-7 inline-flex items-center justify-center rounded-md border-0 bg-transparent text-band-text',
      'font-sans text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-120',
      ONE_LINE_LEADING,
      'enabled:hover:bg-band-hover data-[on]:bg-band-hover',
      'disabled:opacity-45 disabled:cursor-not-allowed',
      iconOnly ? 'w-7 p-0' : 'gap-1.5 px-2.5',
   )
}
