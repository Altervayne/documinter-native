/*
 * The Data section: everything on a node the data drives. A Repeat or a repeated grid row has its own
 * (RepeatDataFields.tsx). Any other node: a table's repeat (which row, over which array, how many items the sample
 * holds, and the way back to a static row), its Row text color (RowColorField.tsx), then Nested items and, for a tree,
 * its indent, numbering and page breaks, then the repeating range's Items, Item style rules and Row rules, tree or
 * flat (TreeDataFields.tsx); the node's Visibility and Style rules, the rules inside it, and Repeat for each item of
 * where a repeat can start. A node of a repeat's template hidden in some of the copies says in how many.
 */

// -- Icon Imports --
import { Repeat, X } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useFieldChips } from '../../contexts/FieldChipContext'
import { useTableRepeat } from '../../hooks/useTableRepeat'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { treeRangeOf } from '../../lib/typst/model/bindingOperations'
import { repeatedRangeOf } from '../../lib/typst/model/tableLines'
import { lastKey } from '../../lib/typst/model/dataPath'
import { displayedRowNumber } from '../../lib/typst/press/dataLabels'
import { nodesHiddenInSomeItems } from '../../lib/typst/press/hiddenNodes'
import { treeFactsOf } from '../../lib/typst/press/treeFacts'
import { repeatHolderOf } from '../../lib/typst/repeatMenuEntries'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { InsideBlockField } from '../TypstRules/InsideBlockField'
import { StyleRulesField } from '../TypstRules/StyleRulesField'
import { VisibilityField } from '../TypstRules/VisibilityField'
import { RepeatDataFields } from './RepeatDataFields'
import { RepeatStartField } from './RepeatStartField'
import { RowColorField } from './RowColorField'
import { NestedItemsField, RangeItemFields, TreeLayoutFields } from './TreeDataFields'

// -- Type Imports --
import type { BlockNode, FlowNode } from '../../lib/typst/model/types'

// #############
// # COMPONENT #
// #############

export function DataFields({ node, leaf }: { node: FlowNode; leaf: BlockNode | null }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const holder = repeatHolderOf(node)
   if (holder !== null) return <RepeatDataFields holder={holder} />
   const target = { kind: 'node', nodeId: node.id } as const
   const hiddenIn = nodesHiddenInSomeItems(editing.document).get(node.id)
   const hiddenLine = hiddenIn === undefined ? undefined : t.typstHiddenInSome.replace('{hidden}', String(hiddenIn.hidden)).replace('{count}', String(hiddenIn.of))
   return (
      <>
         {leaf?.type === 'table' && <RepeatsField table={leaf} />}
         {leaf?.type === 'table' && <RowColorField table={leaf} />}
         {leaf?.type === 'table' && <TableTreeFields table={leaf} />}
         {/* Keyed by node: a condition removed with Always is kept to put back only while this node is selected. */}
         <VisibilityField key={node.id} target={target} help={hiddenLine} />
         <StyleRulesField target={target} />
         <InsideBlockField node={node} />
         <RepeatStartField node={node} />
      </>
   )
}

/** A repeating table's range: Nested items, the layout of the levels once it nests, and the range's Items, Item style
 *  rules and Row rules, tree or flat. */
function TableTreeFields({ table }: { table: BlockNode }) {
   const range = repeatedRangeOf(table)
   if (range === null || range.repeat === undefined) return null
   const tree = treeRangeOf(table)
   return (
      <>
         <NestedItemsField table={table} range={range} />
         {tree !== null && <TreeLayoutFields table={table} range={tree} />}
         <RangeItemFields table={table} range={range} isTree={tree !== null} />
      </>
   )
}

/** A table whose row repeats: which row, over which array and how many items the sample holds (and, for a tree, the
 *  items under each), and the way back to a static row. */
function RepeatsField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const chips = useFieldChips()
   const repeat = useTableRepeat()
   const binding = repeatedRangeOf(table)
   if (binding === null || binding.repeat === undefined) return null
   const array = binding.repeat
   const child = binding.nested === undefined ? null : lastKey(binding.nested)
   const counted = treeFactsOf(editing.document, table.id)?.items ?? chips?.itemCount(array) ?? 0
   const summary = (child === null ? t.typstRepeatSummary : t.typstTreeSummaryTree)
      .replace('{row}', String(displayedRowNumber(binding.row)))
      .replace('{count}', String(child === null ? chips?.itemCount(array) ?? 0 : counted))
   const parts = summary.split(/({array}|{field})/)
   return (
      <TypstInspectorField label={t.typstRepeatField}>
         <div className="flex items-start gap-2 text-xs leading-[17px] text-text">
            <Repeat size={13} className="mt-px shrink-0 text-data" />
            <span>{parts.map((part, index) => {
               if (part === '{array}') return <b key={index} className="font-mono font-medium text-data">{array}</b>
               if (part === '{field}') return <b key={index} className="font-mono font-medium text-data">{child}</b>
               return part
            })}</span>
         </div>
         <div>
            <Button variant="ghost" size="sm" onClick={() => repeat.stopRepeating(table.id)}><X size={13} />{t.typstRepeatStop}</Button>
         </div>
      </TypstInspectorField>
   )
}
