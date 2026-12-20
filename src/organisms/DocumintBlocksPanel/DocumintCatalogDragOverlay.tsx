// -- React Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Ban } from 'lucide-react'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { BLOCK_ICONS_MAP } from '../../lib/constants'
import { documintCardDescription, documintCardName } from '../../lib/documintCatalog/entries'

// -- Component Imports --
import { CatalogCard } from '../../molecules/CatalogCard/CatalogCard'
import { CatalogCardGhost } from '../../molecules/CatalogCard/CatalogCardGhost'
import { DragPuck } from '../../molecules/DragPuck'
import { DocumintCardPreview } from './DocumintCardPreview'

// -- Type Imports --
import type { DocumintCardDrag } from './useDocumintCardDrag'

/** What a Documint card drag draws over the app: a lifted copy of the card under the pointer and, over the canvas,
 *  the puck naming the block, muted with the reason where the card cannot land. The landing line is the canvas's own.
 *  Portaled to the body so a docked or floating panel never clips it. */
export function DocumintCatalogDragOverlay({ drag }: { drag: DocumintCardDrag }) {
   const { t } = useLang()
   const name = documintCardName(drag.type, t)
   const BlockIcon = drag.isRefused ? Ban : BLOCK_ICONS_MAP[drag.type]
   return createPortal(
      <>
         <CatalogCardGhost
            pointerX={drag.pointerX}
            pointerY={drag.pointerY}
            catalogWidth={drag.catalogWidth}
            cardWidth={drag.cardWidth}
            isOverCanvas={drag.isOverCanvas}
         >
            <CatalogCard
               name={name}
               description={documintCardDescription(drag.type, t)}
               preview={<DocumintCardPreview type={drag.type} />}
               variant="ghost"
            />
         </CatalogCardGhost>
         <DragPuck
            tone={drag.isRefused ? 'refused' : 'accent'}
            placement="beside"
            isShown={drag.isOverCanvas}
            startX={drag.pointerX}
            startY={drag.pointerY}
            pill={{ look: 'label', icon: <BlockIcon size={12} />, kind: name, detail: drag.isRefused ? t.documintCatalogNestRefusal : '' }}
         />
      </>,
      document.body,
   )
}
