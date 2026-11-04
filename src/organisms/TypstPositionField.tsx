// -- Icon Imports --
import { Anchor, Pin } from 'lucide-react'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditingActions } from '../contexts/TypstEditingContext'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

interface TypstPositionFieldProps {
   itemId:   NodeId
   /** Whether the item stays on the page (a page template item) or moves with the text (anchored in the flow). */
   isOnPage: boolean
}

/** A placed item's Position field: Stay on page or Move with text. The page runs the switch, since it holds where
 *  the item is drawn. */
export function TypstPositionField({ itemId, isOnPage }: TypstPositionFieldProps) {
   const { t } = useLang()
   const editing = useTypstEditingActions()
   return (
      <TypstInspectorField label={t.typstPlacedPosition}>
         <SegmentedIconToggle<'page' | 'flow'>
            options={[
               { value: 'page', label: t.typstPlacedStayOnPage, icon: <Pin size={13} /> },
               { value: 'flow', label: t.typstPlacedMoveWithText, icon: <Anchor size={13} /> },
            ]}
            value={isOnPage ? 'page' : 'flow'}
            onChange={to => { if (to !== (isOnPage ? 'page' : 'flow')) editing.requestPosition(itemId, to) }}
            ariaLabel={isOnPage ? t.typstPlacedStayTitle : t.typstPlacedMoveTitle}
         />
      </TypstInspectorField>
   )
}
