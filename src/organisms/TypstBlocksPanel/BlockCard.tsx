// -- React Imports --
import type { PointerEvent as ReactPointerEvent } from 'react'

// -- Type Imports --
import type { CatalogCardKind } from '../../lib/typst/blockKinds'

// -- Lib / Context Imports --
import { blockKindLabel, catalogDescription, isActionCardKind } from '../../lib/typst/blockKinds'
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { BlockCardPreview } from './BlockCardPreview'

/** 'selected' marks the card inserted last, 'lifted' the card being dragged, 'ghost' the copy under the pointer, 'armed'
 *  an action card whose action is running. */
type BlockCardVariant = 'default' | 'selected' | 'lifted' | 'ghost' | 'armed'

interface BlockCardProps {
   kind:           CatalogCardKind
   variant:        BlockCardVariant
   onClick?:       (card: HTMLElement) => void
   onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void
   /** Why the card inserts nothing here, in place of its description; a disabled card neither inserts nor drags. */
   disabledHint?:  string
   /** The key that runs an action card, drawn on the corner of its miniature. */
   keyCap?:        string
}

const VARIANT_CLASSES: Record<BlockCardVariant, string> = {
   default:  'border-border bg-raised hover:border-faint hover:bg-hover',
   selected: 'border-accent-fill/70 bg-raised shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-accent-fill)_70%,transparent)]',
   lifted:   'border-dashed border-accent-fill bg-raised opacity-45',
   ghost:    'border-accent-fill bg-raised shadow-[0_18px_40px_rgba(0,0,0,0.35)]',
   armed:    'border-accent-fill bg-[color-mix(in_srgb,var(--color-accent-fill)_8%,var(--color-raised))] shadow-[0_0_0_1px_var(--color-accent-fill)]',
}

/** One card of the block catalog: a miniature of the block on paper, then its name and a one-line
 *  description. A click inserts it; a drag carries it onto the page. An action card runs its action on a click instead,
 *  stays armed while the action runs, and is never dragged. The Library card takes a full row, its miniature at the
 *  left and its description wrapping. */
export function BlockCard({ kind, variant, onClick, onPointerDown, disabledHint, keyCap }: BlockCardProps) {
   const { t } = useLang()
   const name = blockKindLabel(kind, t)
   const description = catalogDescription(kind, t)
   const isAction = isActionCardKind(kind)
   const isArmed = variant === 'armed'
   const isLibrary = kind === 'library'
   const hint = !isAction
      ? t.typstCatalogCardHint
      : isLibrary
         ? isArmed ? t.typstCatalogLibraryOpenHint : t.typstCatalogLibraryHint
         : isArmed ? t.typstCatalogActionArmedHint : t.typstCatalogActionHint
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
         aria-pressed={isAction ? isArmed : undefined}
         title={hint.replace('{name}', name).replace('{description}', description).replace('{key}', keyCap ?? '')}
         className={`relative flex w-full min-w-0 touch-none select-none overflow-hidden rounded-[11px] border text-left transition-colors ${
            isLibrary ? 'col-span-full flex-row items-stretch' : 'flex-col'
         } ${isAction ? 'cursor-pointer' : 'cursor-grab'} ${VARIANT_CLASSES[variant]}`}
      >
         <BlockCardPreview kind={kind} />
         {keyCap !== undefined && <kbd className="catalog-card-key">{keyCap}</kbd>}
         <span className={`flex min-w-0 flex-col gap-px px-2.5 pb-2 pt-[7px] ${isLibrary ? 'justify-center' : ''}`}>
            <span className="text-[13px] font-semibold leading-[17px] text-text">{name}</span>
            <span className={`text-[10.5px] leading-[14px] text-muted ${isLibrary ? '' : 'truncate'}`}>{description}</span>
         </span>
      </button>
   )
}
