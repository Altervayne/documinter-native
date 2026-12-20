// -- React Imports --
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'

export type CatalogCardVariant = 'default' | 'selected' | 'lifted' | 'ghost' | 'armed'

interface CatalogCardProps {
   name:           string
   description:    string
   /** The miniature: a CatalogThumb. */
   preview:        ReactNode
   variant:        CatalogCardVariant
   onClick?:       (card: HTMLElement) => void
   onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void
   /** The tooltip. */
   title?:         string
   /** The card neither inserts nor drags: dimmed, with a not-allowed pointer. */
   isDisabled?:    boolean
   /** Why the card is disabled, in place of its description and as its tooltip. */
   disabledHint?:  string
   /** An action card runs its action on a click instead of being dragged; it reads as a toggle while armed. */
   isAction?:      boolean
   /** The Library card: a full row, its miniature at the left and its description wrapping. */
   isWide?:        boolean
   /** The key that runs an action card, drawn on the corner of its miniature. */
   keyCap?:        string
   /** A press leaves the focus where it is, so a text field being typed in keeps its caret until the click. */
   keepsFocus?:    boolean
}

const VARIANT_CLASSES: Record<CatalogCardVariant, string> = {
   default:  'border-border bg-raised hover:border-faint hover:bg-hover',
   selected: 'border-accent-fill/70 bg-raised shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-accent-fill)_70%,transparent)]',
   lifted:   'border-dashed border-accent-fill bg-raised opacity-45',
   ghost:    'border-accent-fill bg-raised shadow-[0_18px_40px_rgba(0,0,0,0.35)]',
   armed:    'border-accent-fill bg-[color-mix(in_srgb,var(--color-accent-fill)_8%,var(--color-raised))] shadow-[0_0_0_1px_var(--color-accent-fill)]',
}

/** One card of a block catalog: a miniature of the block on paper, then its name and a one-line description. The
 *  shell of both the Typst and the Documint catalogs, which each supply the texts and the miniature. */
export function CatalogCard({
   name, description, preview, variant, onClick, onPointerDown, title, isDisabled, disabledHint, isAction, isWide, keyCap, keepsFocus,
}: CatalogCardProps) {
   if (isDisabled === true) {
      return (
         <button
            type="button"
            aria-disabled="true"
            title={disabledHint}
            className="flex w-full min-w-0 cursor-not-allowed select-none flex-col overflow-hidden rounded-[11px] border border-border bg-raised text-left opacity-[0.62]"
         >
            {preview}
            <span className="flex min-w-0 flex-col gap-px px-2.5 pb-2 pt-[7px]">
               <span className="text-[13px] font-semibold leading-[17px] text-text">{name}</span>
               <span className="text-[10.5px] leading-[14px] text-muted">{disabledHint ?? description}</span>
            </span>
         </button>
      )
   }
   return (
      <button
         type="button"
         onClick={onClick === undefined ? undefined : event => onClick(event.currentTarget)}
         onPointerDown={onPointerDown}
         onMouseDown={keepsFocus === true ? event => event.preventDefault() : undefined}
         aria-pressed={isAction === true ? variant === 'armed' : undefined}
         title={title}
         className={`relative flex w-full min-w-0 touch-none select-none overflow-hidden rounded-[11px] border text-left transition-colors ${
            isWide === true ? 'col-span-full flex-row items-stretch' : 'flex-col'
         } ${isAction === true ? 'cursor-pointer' : 'cursor-grab'} ${VARIANT_CLASSES[variant]}`}
      >
         {preview}
         {keyCap !== undefined && <kbd className="catalog-card-key">{keyCap}</kbd>}
         <span className={`flex min-w-0 flex-col gap-px px-2.5 pb-2 pt-[7px] ${isWide === true ? 'justify-center' : ''}`}>
            <span className="text-[13px] font-semibold leading-[17px] text-text">{name}</span>
            <span className={`text-[10.5px] leading-[14px] text-muted ${isWide === true ? '' : 'truncate'}`}>{description}</span>
         </span>
      </button>
   )
}
