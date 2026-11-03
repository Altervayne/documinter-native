// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { itemCountLabel } from '../../lib/typst/press/dataLabels'
import { sampleForm, sampleInputId, sampleRoot, stepsKey, writableLocation } from '../../lib/typst/press/sampleValues'
import { recursiveChildKey } from '../../lib/typst/press/treeOutline'

// -- Component Imports --
import { DataTypeIcon } from '../../atoms/DataTypeIcon'
import { SampleGrid } from './SampleGrid'
import { SampleOutline } from './SampleOutline'
import { ValueInput } from './SampleValueInput'

// -- Type Imports --
import type { JsonStep } from '../../lib/typst/model/jsonText'
import type { PressLocale } from '../../lib/typst/model/pressFormat'
import type { DataSample, PressLayer } from '../../lib/typst/model/types'
import type { SampleTreeProblem } from '../../lib/typst/press/sampleProblems'
import type { TreeNumberingFor } from '../../lib/typst/press/sampleTree'
import type { SampleFormEntry } from '../../lib/typst/press/sampleValues'
import type { SampleTreeEdits } from '../../hooks/useSampleTreeEdits'
import type { CellTools } from './cellTools'
import type { OutlineReveal } from './SampleOutline'
import type { WriteValue } from './SampleValueInput'

// #########
// # TYPES #
// #########

interface SampleFormProps {
   press:       PressLayer
   sample:      DataSample
   locale:      PressLocale
   /** The locations (stepsKey) of the values the validation flags. */
   problemKeys: ReadonlySet<string>
   /** What the Color and Image cells share (the sample images, the open picker, how an import starts). */
   tools:       CellTools
   onWrite:     WriteValue
   /** The tree warnings of the sample: they ring the totals and mark the deep items of an outline. */
   treeProblems: readonly SampleTreeProblem[]
   /** The edits of an outline (add, indent, outdent, move, delete). */
   treeEdits:   SampleTreeEdits
   /** The numbering the page prints an array's tree in, which the outline writes its numbers in. */
   numberingFor: TreeNumberingFor
   /** An outline item to unfold, select, scroll to and flash (a warning's Show, a problem's link). */
   reveal:      OutlineReveal | null
}

// #############
// # COMPONENT #
// #############

/** The Sample data window's form: the fields in order, an object as a small-caps header over its fields, an
 *  array of objects as a grid (add an item, remove one on hover, drag a row by its number to reorder; an array of
 *  objects inside its items opens under the item), an array whose items hold items of their own kind as an outline,
 *  every other value as the app input of its type. Each value commits on blur or Enter. */
export function SampleForm({ press, sample, locale, problemKeys, tools, onWrite, treeProblems, treeEdits, numberingFor, reveal }: SampleFormProps) {
   const root = sampleRoot(sample.json)

   function write(steps: readonly JsonStep[], valueText: string, gesture?: string): void {
      const location = writableLocation(root, steps, valueText)
      if (location !== null) onWrite(location.steps, location.valueText, gesture)
   }

   return (
      <div className="flex flex-col">
         {sampleForm(press, sample.json).map(entry => (
            <FormEntry
               key={entry.fieldPath}
               entry={entry}
               sample={sample}
               locale={locale}
               problemKeys={problemKeys}
               tools={tools}
               onWrite={write}
               treeProblems={treeProblems}
               treeEdits={treeEdits}
               numberingFor={numberingFor}
               reveal={reveal}
            />
         ))}
      </div>
   )
}

interface FormEntryProps {
   entry:        SampleFormEntry
   sample:       DataSample
   locale:       PressLocale
   problemKeys:  ReadonlySet<string>
   tools:        CellTools
   onWrite:      WriteValue
   treeProblems: readonly SampleTreeProblem[]
   treeEdits:    SampleTreeEdits
   numberingFor: TreeNumberingFor
   reveal:       OutlineReveal | null
}

function FormEntry({ entry, sample, locale, problemKeys, tools, onWrite, treeProblems, treeEdits, numberingFor, reveal }: FormEntryProps) {
   const { t } = useLang()
   if (entry.kind === 'group') {
      return (
         <div className="mb-1.5 mt-2.5 flex items-baseline gap-2 border-b border-border pb-1 text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-muted" style={{ marginLeft: entry.depth * 12 }}>
            {entry.key}
         </div>
      )
   }
   if (entry.kind === 'grid') {
      const childKey = recursiveChildKey(entry.field)
      if (childKey !== null) {
         return (
            <SampleOutline
               entry={entry}
               childKey={childKey}
               numbering={numberingFor(entry.fieldPath)}
               sample={sample}
               locale={locale}
               problemKeys={problemKeys}
               tools={tools}
               onWrite={onWrite}
               problems={treeProblems}
               edits={treeEdits}
               reveal={reveal}
            />
         )
      }
      return (
         <div className="mt-2.5" style={{ marginLeft: entry.depth * 12 }}>
            <div className="mb-1.5 flex items-baseline gap-2 border-b border-border pb-1 text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-muted">
               {entry.field.key}
               <span className="font-mono font-medium normal-case tracking-normal">{itemCountLabel(entry.items.length, t)}</span>
            </div>
            <SampleGrid entry={entry} sample={sample} locale={locale} problemKeys={problemKeys} tools={tools} onWrite={onWrite} />
         </div>
      )
   }
   return (
      <div className="grid grid-cols-[116px_1fr] items-center gap-x-2.5 gap-y-1 py-px" style={{ marginLeft: entry.depth * 12 }}>
         <span className="flex min-w-0 items-center gap-[5px] font-mono text-[11.5px] leading-4 text-muted">
            <DataTypeIcon type={entry.field.type} size={12} className="shrink-0 text-faint" />
            <span className="truncate">{entry.field.key}</span>
         </span>
         <div className="flex min-w-0 items-center gap-2">
            <ValueInput
               field={entry.field}
               value={entry.value}
               steps={entry.steps}
               id={sampleInputId(sample.id, entry.steps)}
               isProblem={problemKeys.has(stepsKey(entry.steps))}
               locale={locale}
               tools={tools}
               onWrite={onWrite}
            />
         </div>
      </div>
   )
}
