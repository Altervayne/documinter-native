/*
 * The pieces every section page is built from: the white strip under the joined section tab (a privacy line, or
 * the question a destructive verb asks first), the grey content area under it, and the grouped lists of the Error
 * log and the Recovery copies (a small-caps label with its count over a rounded box of rows).
 */

// -- React Imports --
import type { ReactNode, Ref } from 'react'

// -- Library Imports --
import { Info, Search, Trash2, X } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../atoms/Button'

// ##########
// # STRIP  #
// ##########

/** The white strip of a section page: 46 px, a hairline under it. */
export function SectionStrip({ children }: { children?: ReactNode }) {
   return (
      <div data-section-strip="" className="flex h-[46px] shrink-0 items-center gap-2.5 border-b border-border bg-strip px-4 text-[12.5px] text-muted">
         {children}
      </div>
   )
}

/** A line of the strip: where a list is kept and what it never holds. */
export function StripNote({ text }: { text: string }) {
   return (
      <>
         <Info size={14} className="shrink-0" />
         <span className="min-w-0 flex-1 leading-[1.35]">{text}</span>
      </>
   )
}

interface StripSearchProps {
   value:         string
   onChange:      (value: string) => void
   placeholder:   string
   /** For a page that focuses its search from a shortcut. */
   inputRef?:     Ref<HTMLInputElement>
   /** The shortcut that focuses the field, drawn at its right end while it is empty. */
   shortcutHint?: string
}

/** The search field of a strip. Esc clears it first, and a second Esc leaves the Main menu (the shortcuts treat a field
 *  that still holds text as the nearer target). */
export function StripSearch({ value, onChange, placeholder, inputRef, shortcutHint }: StripSearchProps) {
   return (
      <div className="relative w-[220px] min-w-[120px] shrink">
         <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
         <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={event => onChange(event.target.value)}
            onKeyDown={event => { if (event.key === 'Escape' && value !== '') onChange('') }}
            placeholder={placeholder}
            aria-label={placeholder}
            className="h-7 w-full bg-control border border-border rounded-md pl-8 pr-8 text-[13px] text-text outline-none focus:border-accent-fill transition-colors placeholder:text-faint"
         />
         {!value && shortcutHint !== undefined && (
            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10.5px] text-faint pointer-events-none">{shortcutHint}</kbd>
         )}
         {value && (
            <button
               type="button"
               aria-label="Clear search"
               onClick={() => onChange('')}
               className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-text cursor-pointer"
            >
               <X size={14} />
            </button>
         )}
      </div>
   )
}

interface StripConfirmProps {
   text:         string
   cancelLabel:  string
   confirmLabel: string
   onCancel:     () => void
   onConfirm:    () => void
}

/** Asks before a delete that cannot be undone, in the strip, in the place of its note. */
export function StripConfirm({ text, cancelLabel, confirmLabel, onCancel, onConfirm }: StripConfirmProps) {
   return (
      <>
         <span data-strip-confirm="" className="min-w-0 flex-1 text-[12.5px] leading-[1.35] text-text">{text}</span>
         <Button size="sm" variant="ghost" onClick={onCancel}>{cancelLabel}</Button>
         <Button size="sm" variant="danger" onClick={onConfirm}><Trash2 size={12} />{confirmLabel}</Button>
      </>
   )
}

// ############
// # CONTENT  #
// ############

/** The grey step under the strip, scrolling on its own. */
export function SectionContent({ children }: { children: ReactNode }) {
   return <div className="min-h-0 flex-1 overflow-y-auto bg-panel px-6 pt-[18px] pb-7">{children}</div>
}

/** The column a log or a list of copies stands in. */
export function LogPage({ children }: { children: ReactNode }) {
   return <div className="max-w-[860px]">{children}</div>
}

/** The small-caps label of a group of rows, with its count. */
export function LogGroupLabel({ label, count }: { label: string; count: string }) {
   return (
      <div className="flex items-center gap-2 px-0.5 pt-3.5 pb-[7px] text-[10.5px] leading-none font-semibold uppercase tracking-[.06em] text-muted">
         {label}
         <span className="text-[11.5px] font-normal normal-case tracking-normal">{count}</span>
      </div>
   )
}

/** The rounded box the rows of a group stand in. */
export function LogBox({ children }: { children: ReactNode }) {
   return <div className="overflow-hidden rounded-lg bg-raised ring-1 ring-border">{children}</div>
}
