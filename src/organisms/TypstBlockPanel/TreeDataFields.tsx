/*
 * The Data section of a table whose repeated row can nest its items into a tree, after "Repeats": Nested items (the
 * Nest items from... button listing the recursive fields, or once nested the field's chip with its Stop cross and the
 * levels and counts in the sample shown), and for a tree Indent per level, Numbering (1.2.3 or 1.a.i), Page breaks (the
 * two keeps). Any repeating range, tree or flat, then has its Items with its filter, its Item style rules and its Row
 * rules, and a tree adds the note that totals come from the data (only while a filter is set). The range holds a filter
 * and a visibility of its own: Items edits the filter, Row rules the visibility (Show when or Hide when), and both can
 * be set together.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Info, ListTree, X } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTableRepeat } from '../../hooks/useTableRepeat'

// -- Lib Imports --
import { enteredLength } from '../../lib/lengthUnits'
import { lastKey } from '../../lib/typst/model/dataPath'
import { nestableFieldsOf } from '../../lib/typst/model/pressFields'
import { DEFAULT_TREE_INDENT, DEFAULT_TREE_KEEPS, TREE_INDENT_DEPTH_CAP, treeKeepsOf } from '../../lib/typst/model/treeBinding'
import { nestNoneText, nestPickerEntries } from '../../lib/typst/nodeMenuEntries'
import { storedLengthOf } from '../../lib/typst/panelLengths'
import { treeFactsOf } from '../../lib/typst/press/treeFacts'
import { rowTarget } from '../../lib/typst/rules/ruleSubject'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { Checkbox } from '../../atoms/Checkbox'
import { LengthField } from '../../atoms/LengthField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { ContextMenu } from '../../molecules/ContextMenu'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { TypstPanelNote } from '../../molecules/TypstPanelNote'
import { StyleRulesField } from '../TypstRules/StyleRulesField'
import { VisibilityField } from '../TypstRules/VisibilityField'

// -- Type Imports --
import type { BlockNode, NumberingPreset, TableRowBinding } from '../../lib/typst/model/types'

// The indent per level may be 0 to 40 mm: more would push the first cell off the page before level 6.
const INDENT_RANGE = { minMm: 0, maxMm: 40 }

const NUMBERINGS: NumberingPreset[] = ['numbers', 'letters']

// ##########
// # NESTED #
// ##########

/** Nested items: the Nest items from... button on a repeating row (a list of the recursive fields under the repeated
 *  items), or the nested field's chip with a Stop cross and, in the sample shown, its levels and counts. */
export function NestedItemsField({ table, range }: { table: BlockNode; range: TableRowBinding }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const repeat = useTableRepeat()
   const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
   const array = range.repeat
   if (array === undefined) return null
   const nested = range.nested
   if (nested !== undefined) {
      const facts = treeFactsOf(editing.document, table.id)
      const summary = facts === null ? null : (facts.levels === 1 ? t.typstTreeNestSummaryOne : t.typstTreeNestSummary)
         .replace('{levels}', String(facts.levels)).replace('{count}', String(facts.items)).replace('{printed}', String(facts.printed))
      return (
         <TypstInspectorField label={t.typstTreeNestField}>
            <div data-nested-chip="" className="flex min-h-7 items-center gap-1.5 rounded-md border border-data/40 bg-data/6 py-0 pl-1.5 pr-1">
               <ListTree size={13} className="shrink-0 text-data" />
               <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-data">{lastKey(nested)}</span>
               <button
                  type="button"
                  data-stop-nesting=""
                  title={`${t.typstTreeNestStop}. ${t.typstTreeNestStopHint}`}
                  aria-label={t.typstTreeNestStop}
                  onClick={() => repeat.stopNesting(table.id)}
                  className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted transition-colors hover:bg-hover hover:text-text"
               >
                  <X size={13} />
               </button>
            </div>
            {summary !== null && <span data-nested-summary="" className="text-[11.5px] leading-snug text-text">{summary}</span>}
         </TypstInspectorField>
      )
   }
   const hasNestable = nestableFieldsOf(editing.document.press?.fields ?? [], array).length > 0
   const help = hasNestable ? t.typstTreeNestPickerHint.replace('{array}', () => lastKey(array)) : nestNoneText(t, array)
   return (
      <TypstInspectorField label={t.typstTreeNestField} help={help}>
         <div>
            <Button size="sm" data-nest-button="" disabled={!hasNestable} className="disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-control" onClick={event => {
               const box = event.currentTarget.getBoundingClientRect()
               setMenuAt({ x: box.left, y: box.bottom + 4 })
            }}>
               <ListTree size={13} />{t.typstTreeNestButton}
            </Button>
         </div>
         {menuAt !== null && (
            <ContextMenu
               position={menuAt}
               entries={nestPickerEntries(t, editing.document, array, path => repeat.nestItems(table.id, range.row, path))}
               onClose={() => setMenuAt(null)}
               className="min-w-[240px]"
            />
         )}
      </TypstInspectorField>
   )
}

// ########
// # TREE #
// ########

/** Indent per level, Numbering and Page breaks of a table that nests, each off its default carrying a reset. */
export function TreeLayoutFields({ table, range }: { table: BlockNode; range: TableRowBinding }) {
   const { t } = useLang()
   const repeat = useTableRepeat()
   const keeps = treeKeepsOf(range)
   const numbering = range.numbering ?? 'numbers'
   const keepsAreDefault = keeps.withFirstChild === DEFAULT_TREE_KEEPS.withFirstChild && keeps.repeatOpen === DEFAULT_TREE_KEEPS.repeatOpen
   return (
      <>
         <TypstInspectorField
            label={t.typstTreeIndent}
            help={t.typstTreeIndentHelp.replace('{cap}', String(TREE_INDENT_DEPTH_CAP + 1))}
            reset={range.indent === undefined ? null : { to: `${DEFAULT_TREE_INDENT.value} ${DEFAULT_TREE_INDENT.unit}`, onReset: () => repeat.setTreeIndent(table.id, null) }}
         >
            <LengthField
               value={storedLengthOf(range.indent ?? DEFAULT_TREE_INDENT)}
               range={INDENT_RANGE}
               ariaLabel={t.typstTreeIndent}
               onCommit={entered => { if (entered !== null) repeat.setTreeIndent(table.id, enteredLength(entered)) }}
               className="w-full"
            />
         </TypstInspectorField>

         <TypstInspectorField
            label={t.typstTreeNumbering}
            help={t.typstTreeNumberingHelp}
            reset={numbering === 'numbers' ? null : { to: '1.2.3', onReset: () => repeat.setTreeNumbering(table.id, 'numbers') }}
         >
            <SegmentedIconToggle<NumberingPreset>
               options={NUMBERINGS.map(value => ({ value, label: value === 'numbers' ? '1.2.3' : '1.a.i' }))}
               value={typeof numbering === 'string' ? numbering : 'numbers'}
               onChange={next => repeat.setTreeNumbering(table.id, next)}
               ariaLabel={t.typstTreeNumbering}
            />
         </TypstInspectorField>

         <TypstInspectorField
            label={t.typstTreePageBreaks}
            help={t.typstTreeRepeatOpenHelp}
            reset={keepsAreDefault ? null : { to: t.typstTreePageBreaksDefault, onReset: () => repeat.setTreeKeeps(table.id, DEFAULT_TREE_KEEPS) }}
         >
            <div className="flex flex-col gap-1.5">
               <Checkbox
                  checked={keeps.withFirstChild}
                  onChange={checked => repeat.setTreeKeeps(table.id, { withFirstChild: checked })}
                  label={t.typstTreeKeepFirst}
               />
               <Checkbox
                  checked={keeps.repeatOpen}
                  onChange={checked => repeat.setTreeKeeps(table.id, { repeatOpen: checked })}
                  label={t.typstTreeRepeatOpen}
               />
            </div>
         </TypstInspectorField>
      </>
   )
}

/** Items with its filter, the Item style rules, then the Row rules, all of the repeating range's own: Items is the
 *  range's items filter, Row rules its own visibility, and the two can be set together. A tree adds the note that
 *  totals come from the data while a filter is set, and its Row rules help speaks of sub-rows. */
export function RangeItemFields({ table, range, isTree }: { table: BlockNode; range: TableRowBinding; isTree: boolean }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const rows = rowTarget(editing.document, table.id, range.row)
   const filter = { kind: 'filter', nodeId: table.id, row: range.row } as const
   return (
      <>
         {/* Keyed by target: a condition removed with All items is kept to put back only while this table is selected. */}
         <VisibilityField key={`tree-filter:${table.id}`} target={filter} help={t.typstTreeItemsHint} />
         {isTree && range.filter !== undefined && <TypstPanelNote icon={<Info size={13} />}><span data-totals-note="">{t.typstTreeFilterNote}</span></TypstPanelNote>}
         <StyleRulesField target={rows} asItems />
         <VisibilityField key={`tree-rows:${table.id}`} target={rows} help={isTree ? t.typstTreeRowRulesHelp : t.typstRepeatRowRulesHelp} asRowRules />
      </>
   )
}
