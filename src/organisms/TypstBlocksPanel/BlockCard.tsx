// -- React Imports --
import type { PointerEvent as ReactPointerEvent } from 'react'

// -- Type Imports --
import type { CatalogCardKind } from '../../lib/typst/blockKinds'
import type { CatalogCardVariant } from '../../molecules/CatalogCard/CatalogCard'

// -- Lib / Context Imports --
import { blockKindLabel, catalogDescription, isActionCardKind } from '../../lib/typst/blockKinds'
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { BlockCardPreview } from './BlockCardPreview'
import { CatalogCard } from '../../molecules/CatalogCard/CatalogCard'

interface BlockCardProps {
   kind:           CatalogCardKind
   variant:        CatalogCardVariant
   onClick?:       (card: HTMLElement) => void
   onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void
   /** Why the card inserts nothing here, in place of its description; a disabled card neither inserts nor drags. */
   disabledHint?:  string
   /** The key that runs an action card, drawn on the corner of its miniature. */
   keyCap?:        string
}

/** One card of the Typst block catalog: a miniature of the block on paper, then its name and a one-line
 *  description. A click inserts it; a drag carries it onto the page. An action card runs its action on a click instead,
 *  stays armed while the action runs, and is never dragged. The Library card takes a full row. */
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
   return (
      <CatalogCard
         name={name}
         description={description}
         preview={<BlockCardPreview kind={kind} />}
         variant={variant}
         onClick={onClick}
         onPointerDown={onPointerDown}
         title={hint.replace('{name}', name).replace('{description}', description).replace('{key}', keyCap ?? '')}
         isDisabled={disabledHint !== undefined}
         disabledHint={disabledHint}
         isAction={isAction}
         isWide={isLibrary}
         keyCap={keyCap}
      />
   )
}
