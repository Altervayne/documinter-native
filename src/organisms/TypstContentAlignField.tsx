/*
 * The Block panel's Align content field of a placed frame, in its Frame section: where what the frame holds sits
 * in it, left, centered or right, then top, middle or bottom, as two icon toggles on one row. Content can sit higher
 * or lower only in a frame taller than it, so the vertical toggle is disabled, keeping its value and saying why,
 * while the frame has no height. An image frame has no such field: its fit places its picture. Each change is one
 * undo step; the top left is the default.
 */

// -- Type Imports --
import type { PlacedContentAlign, PlacedNode } from '../lib/typst/model/types'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { contentAlignOf, contentAlignReach, setPlacedContentAlign } from '../lib/typst/model/placedContentAlign'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { ContentAlignToggles } from '../molecules/ContentAlignToggles'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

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

   return (
      <TypstInspectorField
         label={t.typstContentAlign}
         help={hasHeight ? undefined : t.typstContentAlignNoHeight}
         reset={node.contentAlign === undefined ? null : {
            to:      `${t.typstContentLeft}, ${t.typstContentTop}`,
            onReset: () => choose({ horizontal: 'left', vertical: 'top' }),
         }}
      >
         <ContentAlignToggles
            horizontal={current.horizontal}
            vertical={current.vertical}
            onHorizontal={horizontal => choose({ ...current, horizontal })}
            onVertical={vertical => choose({ ...current, vertical })}
            verticalRefusal={hasHeight ? undefined : t.typstContentAlignNoHeight}
         />
      </TypstInspectorField>
   )
}
