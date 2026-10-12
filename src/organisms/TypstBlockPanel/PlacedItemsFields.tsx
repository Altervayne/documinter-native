/*
 * The Placed items section: the items anchored to the node, each one a way to select it (an item behind the text
 * is never picked by a click on the text), then Place an item here on a node of the main flow, which anchors a new
 * placed item to it and selects it, one undo step.
 */

// -- Icon Imports --
import { Plus } from 'lucide-react'

// -- Context / Hook Imports --
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useLang } from '../../contexts/LangContext'
import { useTypstInsertion } from '../../hooks/useTypstInsertion'

// -- Lib Imports --
import { canPlaceItemAt } from '../../lib/typst/blockPanelSections'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstAnchoredItemsField } from '../TypstAnchoredItemsField'

// -- Type Imports --
import type { FlowNode } from '../../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

const AT_ANCHOR = { unit: 'mm', value: 0 } as const

// #############
// # COMPONENT #
// #############

export function PlacedItemsFields({ node }: { node: FlowNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const insert = useTypstInsertion()
   return (
      <>
         <TypstAnchoredItemsField nodeId={node.id} />
         {canPlaceItemAt(editing.document, node) && (
            <div>
               <Button
                  variant="default"
                  size="sm"
                  onClick={event => insert('placed', { kind: 'anchored', anchorId: node.id, dx: AT_ANCHOR, dy: AT_ANCHOR }, event.currentTarget.getBoundingClientRect(), null)}
               >
                  <Plus size={13} />{t.typstPlaceItemHere}
               </Button>
            </div>
         )}
      </>
   )
}
