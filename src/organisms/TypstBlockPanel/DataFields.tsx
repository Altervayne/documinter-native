/*
 * The Data section: everything on a node the data drives. A table's repeat (which row, over which array, how many
 * items the sample holds, and the way back to a static row), the node's Visibility and Style rules, and the rules
 * inside it.
 */

// -- Icon Imports --
import { Repeat, X } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useFieldChips } from '../../contexts/FieldChipContext'
import { useTableRepeat } from '../../hooks/useTableRepeat'

// -- Lib Imports --
import { repeatedRangeOf } from '../../lib/typst/model/tableLines'
import { displayedRowNumber } from '../../lib/typst/press/dataLabels'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { InsideBlockField } from '../TypstRules/InsideBlockField'
import { StyleRulesField } from '../TypstRules/StyleRulesField'
import { VisibilityField } from '../TypstRules/VisibilityField'

// -- Type Imports --
import type { BlockNode, FlowNode } from '../../lib/typst/model/types'

// #############
// # COMPONENT #
// #############

export function DataFields({ node, leaf }: { node: FlowNode; leaf: BlockNode | null }) {
   const target = { kind: 'node', nodeId: node.id } as const
   return (
      <>
         {leaf?.type === 'table' && <RepeatsField table={leaf} />}
         {/* Keyed by node: a condition removed with Always is kept to put back only while this node is selected. */}
         <VisibilityField key={node.id} target={target} />
         <StyleRulesField target={target} />
         <InsideBlockField node={node} />
      </>
   )
}

/** A table whose row repeats: which row, over which array and how many items the sample holds, and the way
 *  back to a static row. */
function RepeatsField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const chips = useFieldChips()
   const repeat = useTableRepeat()
   const binding = repeatedRangeOf(table)
   if (binding === null || binding.repeat === undefined) return null
   const array = binding.repeat
   const summary = t.typstRepeatSummary
      .replace('{row}', String(displayedRowNumber(binding.row)))
      .replace('{count}', String(chips?.itemCount(array) ?? 0))
   const [before, after = ''] = summary.split('{array}')
   return (
      <TypstInspectorField label={t.typstRepeatField}>
         <div className="flex items-start gap-2 text-xs leading-[17px] text-text">
            <Repeat size={13} className="mt-px shrink-0 text-data" />
            <span>{before}<b className="font-mono font-medium text-data">{array}</b>{after}</span>
         </div>
         <div>
            <Button variant="ghost" size="sm" onClick={() => repeat.stopRepeating(table.id)}><X size={13} />{t.typstRepeatStop}</Button>
         </div>
      </TypstInspectorField>
   )
}
