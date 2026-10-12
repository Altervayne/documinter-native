// -- React Imports --
import type { PointerEvent as ReactPointerEvent } from 'react'

// -- Type Imports --
import type { CatalogBlockKind } from '../../lib/typst/blockKinds'

// -- Lib / Context Imports --
import { blockKindLabel, catalogDescription } from '../../lib/typst/blockKinds'
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { BlockCardPreview } from './BlockCardPreview'

/** 'selected' marks the card inserted last, 'lifted' the card being dragged, 'ghost' the copy under the pointer. */
type BlockCardVariant = 'default' | 'selected' | 'lifted' | 'ghost'

interface BlockCardProps {
   kind:           CatalogBlockKind
   variant:        BlockCardVariant
   onClick?:       (card: HTMLElement) => void
   onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void
   /** Why the card inserts nothing here, in place of its description; a disabled card neither inserts nor drags. */
   disabledHint?:  string
}

const VARIANT_CLASSES: Record<BlockCardVariant, string> = {
   default:  'border-border bg-raised hover:border-faint hover:bg-hover',
   selected: 'border-accent-fill/70 bg-raised shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-accent-fill)_70%,transparent)]',
   lifted:   'border-dashed border-accent-fill bg-raised opacity-45',
   ghost:    'border-accent-fill bg-raised shadow-[0_18px_40px_rgba(0,0,0,0.35)]',
}

/** One card of the block catalog: a miniature of the block on paper, then its name and a one-line
 *  description. A click inserts it; a drag carries it onto the page. */
export function BlockCard({ kind, variant, onClick, onPointerDown, disabledHint }: BlockCardProps) {
   const { t } = useLang()
   const name = blockKindLabel(kind, t)
   const description = catalogDescription(kind, t)
   if (disabledHint !== undefined) {
      return (
         <button
            type="button"
            aria-disabled="true"
            title={disabledHint}
            className="flex w-full min-w-0 cursor-not-allowed select-none flex-col overflow-hidden rounded-[11px] border border-border bg-raised text-left opacity-[0.62]"
         >
            <BlockCardPreview kind={kind} />
            <span className="flex min-w-0 flex-col gap-px px-2.5 pb-2 pt-[7px]">
               <span className="text-[13px] font-semibold leading-[17px] text-text">{name}</span>
               <span className="text-[10.5px] leading-[14px] text-muted">{disabledHint}</span>
            </span>
         </button>
      )
   }
   return (
      <button
         type="button"
         onClick={onClick === undefined ? undefined : event => onClick(event.currentTarget)}
         onPointerDown={onPointerDown}
         title={t.typstCatalogCardHint.replace('{name}', name).replace('{description}', description)}
         className={`flex w-full min-w-0 cursor-grab touch-none select-none flex-col overflow-hidden rounded-[11px] border text-left transition-colors ${VARIANT_CLASSES[variant]}`}
      >
         <BlockCardPreview kind={kind} />
         <span className="flex min-w-0 flex-col gap-px px-2.5 pb-2 pt-[7px]">
            <span className="text-[13px] font-semibold leading-[17px] text-text">{name}</span>
            <span className="truncate text-[10.5px] leading-[14px] text-muted">{description}</span>
         </span>
      </button>
   )
}
