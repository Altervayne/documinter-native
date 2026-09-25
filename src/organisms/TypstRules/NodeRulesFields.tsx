/*
 * The Block panel's rule fields of the selected node, on a document filled from data: its Visibility, its Style
 * rules, and the rules inside it. A document with no field has nothing for a condition to read, so they are not
 * shown there.
 */

// -- Context Imports --
import { useFieldChips } from '../../contexts/FieldChipContext'

// -- Component Imports --
import { InsideBlockField } from './InsideBlockField'
import { StyleRulesField } from './StyleRulesField'
import { VisibilityField } from './VisibilityField'

// -- Type Imports --
import type { FlowNode } from '../../lib/typst/model/types'

export function NodeRulesFields({ node }: { node: FlowNode }) {
   const chips = useFieldChips()
   if (chips?.hasFields !== true || node.kind === 'break' || node.kind === 'pageNumber') return null
   const target = { kind: 'node', nodeId: node.id } as const
   return (
      <>
         {/* Keyed by node: a condition removed with Always is kept to put back only while this node is selected. */}
         <VisibilityField key={node.id} target={target} />
         <StyleRulesField target={target} />
         <InsideBlockField node={node} />
      </>
   )
}
