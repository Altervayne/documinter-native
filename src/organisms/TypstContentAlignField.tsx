/*
 * The Block panel's Align content field of a placed frame, opening its Frame group: where what the frame holds sits
 * in it, left, centered or right, then top, middle or bottom, as two icon toggles on one row. Content can sit higher
 * or lower only in a frame taller than it, so the vertical toggle is disabled, keeping its value and saying why,
 * while the frame has no height. An image frame has no such field: its fit places its picture. Each change is one
 * undo step.
 */

// -- Icon Imports --
import {
   AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart,
   AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart,
} from 'lucide-react'

// -- Type Imports --
import type { PlacedContentAlign, PlacedNode } from '../lib/typst/model/types'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { contentAlignOf, contentAlignReach, setPlacedContentAlign } from '../lib/typst/model/placedContentAlign'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// #############
// # CONSTANTS #
// #############

const ICON_SIZE = 14

// #############
// # COMPONENT #
// #############

export function TypstContentAlignField({ node }: { node: PlacedNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const reach = contentAlignReach(node)
   if (reach === 'none') return null
   const current = contentAlignOf(node)
   const hasHeight = reach === 'both'

   const choose = (align: PlacedContentAlign): void => {
      editing.commit(typstPropertyUndoKind(node.id, 'content-align'), document => setPlacedContentAlign(document, node.id, align), { coalesce: false })
   }
   const verticalTitle = (title: string): string => hasHeight ? title : t.typstContentAlignNoHeight

   return (
      <TypstInspectorField label={t.typstContentAlign} help={hasHeight ? undefined : t.typstContentAlignNoHeight}>
         <div className="content-align-row">
            <SegmentedIconToggle<PlacedContentAlign['horizontal']>
               options={[
                  { value: 'left',   label: t.typstContentLeft,   title: t.typstContentAlignLeft,   icon: <AlignHorizontalJustifyStart size={ICON_SIZE} /> },
                  { value: 'center', label: t.typstContentCenter, title: t.typstContentAlignCenter, icon: <AlignHorizontalJustifyCenter size={ICON_SIZE} /> },
                  { value: 'right',  label: t.typstContentRight,  title: t.typstContentAlignRight,  icon: <AlignHorizontalJustifyEnd size={ICON_SIZE} /> },
               ]}
               value={current.horizontal}
               onChange={horizontal => choose({ ...current, horizontal })}
               ariaLabel={t.typstContentAlign}
               iconOnly
            />
            <SegmentedIconToggle<PlacedContentAlign['vertical']>
               options={[
                  { value: 'top',     label: t.typstContentTop,    title: verticalTitle(t.typstContentAlignTop),    icon: <AlignVerticalJustifyStart size={ICON_SIZE} />,  disabled: !hasHeight },
                  { value: 'horizon', label: t.typstContentMiddle, title: verticalTitle(t.typstContentAlignMiddle), icon: <AlignVerticalJustifyCenter size={ICON_SIZE} />, disabled: !hasHeight },
                  { value: 'bottom',  label: t.typstContentBottom, title: verticalTitle(t.typstContentAlignBottom), icon: <AlignVerticalJustifyEnd size={ICON_SIZE} />,    disabled: !hasHeight },
               ]}
               value={current.vertical}
               onChange={vertical => choose({ ...current, vertical })}
               ariaLabel={t.typstContentAlign}
               iconOnly
            />
         </div>
      </TypstInspectorField>
   )
}
