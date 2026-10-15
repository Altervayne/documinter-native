/*
 * The Data section: everything on a node the data drives. A table's repeat (which row, over which array, how many
 * items the sample holds, and the way back to a static row), a Repeat with no array yet (Choose an array...) or with
 * no item in the sample shown (a sample with items to preview), the node's Visibility and Style rules, and the rules
 * inside it.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Brackets, Info, Repeat, X } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useFieldChips } from '../../contexts/FieldChipContext'
import { useTableRepeat } from '../../hooks/useTableRepeat'
import { usePressActions } from '../../hooks/usePressActions'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { repeatedRangeOf } from '../../lib/typst/model/tableLines'
import { displayedRowNumber } from '../../lib/typst/press/dataLabels'
import { repeatsPrintingNoCopy } from '../../lib/typst/press/hiddenNodes'
import { itemCountAt } from '../../lib/typst/press/sampleValues'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { TypstPanelNote } from '../../molecules/TypstPanelNote'
import { TypstRepeatArrayMenu } from '../TypstRepeatArrayMenu'
import { InsideBlockField } from '../TypstRules/InsideBlockField'
import { StyleRulesField } from '../TypstRules/StyleRulesField'
import { VisibilityField } from '../TypstRules/VisibilityField'

// -- Type Imports --
import type { BlockNode, FlowNode, RepeatNode } from '../../lib/typst/model/types'

// #############
// # COMPONENT #
// #############

export function DataFields({ node, leaf }: { node: FlowNode; leaf: BlockNode | null }) {
   const chips = useFieldChips()
   const target = { kind: 'node', nodeId: node.id } as const
   // A document without fields has no rule to write yet: a Repeat there offers its array menu alone.
   if (node.kind === 'repeat' && chips?.hasFields !== true) return <RepeatArrayField repeat={node} />
   return (
      <>
         {node.kind === 'repeat' && <RepeatArrayField repeat={node} />}
         {leaf?.type === 'table' && <RepeatsField table={leaf} />}
         {/* Keyed by node: a condition removed with Always is kept to put back only while this node is selected. */}
         <VisibilityField key={node.id} target={target} />
         <StyleRulesField target={target} />
         <InsideBlockField node={node} />
      </>
   )
}

/** A Repeat with no array: "No array yet" and Choose an array..., opening the arrays of the document. With one and
 *  no item in the sample shown: why no copy prints, and a sample with items to preview. */
function RepeatArrayField({ repeat }: { repeat: RepeatNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const pressActions = usePressActions()
   const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
   const array = repeat.array
   if (array === undefined) {
      return (
         <TypstInspectorField label={t.typstRepeatsFor}>
            <div className="text-xs text-muted">{t.typstRepeatNoArray}</div>
            <div>
               <Button
                  size="sm"
                  onClick={event => {
                     const box = event.currentTarget.getBoundingClientRect()
                     setMenu({ x: box.left, y: box.bottom + 4 })
                  }}
               >
                  <Brackets size={13} />{t.typstRepeatChooseButton}
               </Button>
            </div>
            {menu !== null && <TypstRepeatArrayMenu repeatId={repeat.id} position={menu} onClose={() => setMenu(null)} />}
         </TypstInspectorField>
      )
   }
   if (repeatsPrintingNoCopy(editing.document).get(repeat.id) !== 'empty') return null
   const withItems = (editing.document.press?.samples ?? []).find(sample => itemCountAt(sample.json, array) > 0)
   return (
      <TypstPanelNote icon={<Info size={13} />}>
         {t.typstEmptyNote}
         {withItems !== undefined && (
            <span className="mt-1.5 flex">
               <Button size="sm" onClick={() => pressActions.showSample(withItems.id)}>{t.typstPreviewWith.replace('{name}', () => withItems.name)}</Button>
            </span>
         )}
      </TypstPanelNote>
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
