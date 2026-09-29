// -- Icon Imports --
import { Anchor } from 'lucide-react'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { nodeDisplayName } from '../lib/typst/blockKinds'
import { findNode } from '../lib/typst/model/nodeIndex'
import { anchoredRunOf } from '../lib/typst/model/placedAnchors'

// -- Component Imports --
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// #############
// # CONSTANTS #
// #############

const ITEM_NAME_LENGTH = 40

const ENTRY_CLASS = 'flex min-w-0 items-center gap-1.5 self-start text-left text-xs text-text hover:text-accent hover:underline hover:underline-offset-2'

// #############
// # COMPONENT #
// #############

/** The placed items anchored to a node, one entry per item that selects it: the way to an item behind the text,
 *  which a click on the text never picks. Nothing for a node with no anchored item. */
export function TypstAnchoredItemsField({ nodeId }: { nodeId: NodeId }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const items = anchoredRunOf(editing.document, nodeId).flatMap(id => {
      const node = findNode(editing.document, id)?.node
      return node === undefined ? [] : [{ id, name: nodeDisplayName(node, t, ITEM_NAME_LENGTH) }]
   })
   if (items.length === 0) return null

   const entry = (id: NodeId, text: string) => (
      <button key={id} type="button" onClick={() => editing.select(id)} className={ENTRY_CLASS}>
         <Anchor size={13} className="shrink-0 text-muted" />
         <span className="min-w-0 truncate">{text}</span>
      </button>
   )

   return (
      <TypstInspectorField label={t.typstPlacedItems}>
         {items.length === 1
            ? entry(items[0].id, t.typstPlacedItemsOne.replace('{name}', () => items[0].name))
            : (
               <>
                  <span className="text-xs text-muted">{t.typstPlacedItemsMany.replace('{count}', String(items.length))}</span>
                  {items.map(item => entry(item.id, item.name))}
               </>
            )}
      </TypstInspectorField>
   )
}
