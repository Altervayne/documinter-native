// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { MousePointerClick, AlignLeft, AlignCenter, AlignRight, Grid2x2, LayoutTemplate, Repeat, Rows3, X } from 'lucide-react'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../types'
import type { NodeOperations } from '../hooks/useTypstNodeOperations'
import type { NodeHome } from '../lib/typst/nodeHome'
import type { BlockNode, FlowNode, GridNode, TrackSize } from '../lib/typst/model/types'
import type { T } from '../lib/i18n'

// -- Lib / Context / Hook Imports --
import { mergeRuns } from '../lib/inline'
import { blockKindLabel, kindOfNode, nodeTextPreview } from '../lib/typst/blockKinds'
import { nodeHome } from '../lib/typst/nodeHome'
import { nodeRuleEntries } from '../lib/typst/rules/ruleTargets'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../hooks/useTypstNodeOperations'
import { useTableRepeat } from '../hooks/useTableRepeat'
import { displayedRowNumber } from '../lib/typst/press/dataLabels'
import { storedWidthPercent } from '../lib/typst/widthResize'
import { useFieldChips } from '../contexts/FieldChipContext'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { NumberField } from '../atoms/NumberField'
import { Slider } from '../atoms/Slider'
import { TypstBlockIcon } from '../atoms/TypstBlockIcon'
import { RuleIndicator } from '../molecules/RuleIndicator'
import { TypstColumnAlignField } from './TypstColumnAlignField'
import { TypstContentField } from './TypstContentField'
import { HiddenInSampleLine } from './TypstRules/HiddenInSampleLine'
import { NodeRulesFields } from './TypstRules/NodeRulesFields'

// #############
// # CONSTANTS #
// #############

// The leaf types whose single rich text is edited here; structured leaves are edited in their window.
const TEXT_LEAF_TYPES: ReadonlySet<string> = new Set(['p', 'h2', 'h3', 'h4', 'callout'])

const INPUT_CLASS = 'w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60'

const CONTENT_CLASS = 'min-h-[4rem] w-full rounded-md border border-border bg-el px-2 py-1.5 text-xs leading-relaxed text-text outline-none focus:border-accent/60'

// ###########
// # HELPERS #
// ###########

/** The left track's percentage of a grid of exactly two percentage tracks (the promoted two-column
 *  container), or null for any other grid. */
function twoColumnSplit(grid: GridNode): number | null {
   const [left, right] = grid.columns
   if (grid.columns.length !== 2 || left.kind !== 'percent' || right.kind !== 'percent') return null
   return left.value
}

function splitTracks(leftPercent: number): TrackSize[] {
   return [{ kind: 'percent', value: leftPercent }, { kind: 'percent', value: 100 - leftPercent }]
}

/** The title's text, chips, chip rules and text ranges without marks: the title has a look of its own, and a
 *  document without data stores its title as a plain string, so a mark typed with a shortcut would be lost on
 *  save. */
function titleText(content: InlineContent): InlineContent {
   return mergeRuns(content.map(run => {
      const kept: InlineRun = { text: run.text }
      if (run.field !== undefined) kept.field = run.field
      if (run.rules !== undefined) kept.rules = run.rules
      if (run.range !== undefined) kept.range = run.range
      return kept
   }))
}

// #############
// # COMPONENT #
// #############

const TITLE_LENGTH = 60

/** The name the header gives a node: its text, a slot's label, an image's caption, else its kind. */
function nodeTitle(node: FlowNode, t: T): string {
   const preview = nodeTextPreview(node, TITLE_LENGTH)
   if (preview !== '') return preview
   if (node.kind === 'slot' && node.label.trim() !== '') return node.label
   if (node.kind === 'block' && node.type === 'image' && (node.caption ?? '').trim() !== '') return node.caption ?? ''
   return blockKindLabel(kindOfNode(node), t)
}

/** The Block dock panel of a Typst document: the selected node's editable properties. The header names the
 *  node's kind, the node itself and where it lives. A leaf shows its text (for the text types), its layout and
 *  spacing, an image's size and caption, and its anchor; the title its text; a two-column grid its column split.
 *  On a document filled from data, every node also shows its visibility, its style rules and the rules inside
 *  it, the header carries its indicator chip, and a line says when the active sample hides it. Everything else a
 *  leaf holds is edited in its editor window. */
export function TypstBlockPanel() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(editing.selectedId)
   const chips = useFieldChips()

   if (operations === null) {
      return (
         <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
            <MousePointerClick size={20} className="text-muted/40" />
            <span className="text-xs text-muted/60">{t.typstCanvasInspectorEmpty}</span>
         </div>
      )
   }

   const { node } = operations.location
   const kind = kindOfNode(node)
   const home = nodeHome(editing.document, node.id)

   return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
         <div className="shrink-0 border-b border-border px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-muted/60">
               <TypstBlockIcon kind={kind} size={12} className="shrink-0 text-accent" />
               <span className="truncate">{blockKindLabel(kind, t)}</span>
            </div>
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
               <span className="min-w-0 truncate text-sm font-semibold text-text">{nodeTitle(node, t)}</span>
               {chips?.hasFields === true && <RuleIndicator entries={nodeRuleEntries(node)} />}
            </div>
         </div>
         {chips?.hasFields === true && <HiddenInSampleLine nodeId={node.id} />}

         <div className="flex flex-col gap-4 px-3 py-3">
            {home !== null && <LivesOnField home={home} />}
            {node.kind === 'block' && <LeafInspector key={node.id} leaf={node} operations={operations} />}
            {node.kind === 'title' && (
               <TypstContentField
                  key={node.id}
                  nodeId={node.id}
                  field={{ kind: 'title' }}
                  content={node.richText}
                  onCommit={richText => operations.patchNode('title', { richText: titleText(richText) }, 'richText')}
                  placeholder={t.typstCanvasContentPlaceholder}
                  singleLine
                  className="w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60"
               />
            )}
            {node.kind === 'slot' && (
               <TypstContentField
                  key={node.id}
                  nodeId={node.id}
                  field={{ kind: 'slot' }}
                  content={node.richText}
                  onCommit={richText => operations.patchNode('slot', { richText }, 'richText')}
                  placeholder={node.placeholder}
                  className={CONTENT_CLASS}
               />
            )}
            {node.kind === 'grid' && <GridInspector grid={node} operations={operations} />}
            {node.kind !== 'block' && <NodeRulesFields node={node} />}
         </div>
      </div>
   )
}

// ############
// # LIVES ON #
// ############

function LivesOnField({ home }: { home: NodeHome }) {
   const { t } = useLang()
   const icon = home.kind === 'template' ? <LayoutTemplate size={13} /> : home.kind === 'cell' ? <Grid2x2 size={13} /> : <Rows3 size={13} />
   const text = home.kind === 'template'
      ? t.typstBlockLivesOnTemplate.replace('{name}', home.masterName)
      : home.kind === 'cell' ? t.typstBlockLivesOnCell : t.typstBlockLivesOnFlow
   return (
      <div className="flex flex-col gap-1">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{t.typstBlockLivesOn}</span>
         <div className="flex items-center gap-1.5 text-xs text-text">
            <span className="shrink-0 text-muted">{icon}</span>
            <span className="min-w-0 truncate">{text}</span>
         </div>
      </div>
   )
}

// ##########
// # LEAVES #
// ##########

interface LeafInspectorProps {
   leaf:       BlockNode
   operations: NodeOperations
}

function LeafInspector({ leaf, operations }: LeafInspectorProps) {
   const { t } = useLang()
   const width = leaf.blockWidth ?? 100
   const align = leaf.align ?? (leaf.type === 'image' ? 'center' : 'left')

   return (
      <>
         {TEXT_LEAF_TYPES.has(leaf.type) && (
            <TypstContentField
               nodeId={leaf.id}
               field={{ kind: 'richText' }}
               content={leaf.richText ?? []}
               onCommit={richText => operations.patchText({ richText })}
               placeholder={t.typstCanvasContentPlaceholder}
               className={CONTENT_CLASS}
            />
         )}
         {leaf.type === 'table' && <RepeatsField table={leaf} />}
         {leaf.type === 'table' && <TypstColumnAlignField table={leaf} />}
         <NodeRulesFields node={leaf} />
         <InspectorField label={t.typstCanvasWidth}>
            <NumberField
               value={width}
               min={10}
               max={100}
               unit="%"
               ariaLabel={t.typstCanvasWidth}
               invalidHint={t.fieldNotANumber}
               onCommit={next => { if (next !== null) operations.patchLeaf({ blockWidth: storedWidthPercent(next) }, 'blockWidth') }}
               className="w-full"
            />
            <span className="text-[0.68rem] leading-snug text-muted/70">{t.typstCanvasWidthHint}</span>
         </InspectorField>
         <InspectorField label={t.typstCanvasImageAlign}>
            <SegmentedIconToggle
               options={[
                  { value: 'left',   label: t.typstCanvasAlignLeft,   icon: <AlignLeft size={13} /> },
                  { value: 'center', label: t.typstCanvasAlignCenter, icon: <AlignCenter size={13} /> },
                  { value: 'right',  label: t.typstCanvasAlignRight,  icon: <AlignRight size={13} /> },
               ]}
               value={align}
               onChange={value => operations.patchLeaf({ align: value }, 'align')}
               ariaLabel={t.typstCanvasImageAlign}
            />
         </InspectorField>
         <InspectorField label={t.typstCanvasSpaceAbove}>
            <NumberField
               value={leaf.spaceAbove ?? null}
               min={0}
               step={0.25}
               allowEmpty
               liveCommit
               placeholder={t.typstCanvasImageHeightAuto}
               ariaLabel={t.typstCanvasSpaceAbove}
               invalidHint={t.fieldNotANumber}
               onCommit={next => operations.patchLeaf({ spaceAbove: next ?? undefined }, 'spaceAbove')}
               className="w-full"
            />
         </InspectorField>
         <InspectorField label={t.typstCanvasSpaceBelow}>
            <NumberField
               value={leaf.spaceBelow ?? null}
               min={0}
               step={0.25}
               allowEmpty
               liveCommit
               placeholder={t.typstCanvasImageHeightAuto}
               ariaLabel={t.typstCanvasSpaceBelow}
               invalidHint={t.fieldNotANumber}
               onCommit={next => operations.patchLeaf({ spaceBelow: next ?? undefined }, 'spaceBelow')}
               className="w-full"
            />
         </InspectorField>
         {leaf.type === 'image' && (
            <>
               <InspectorField label={t.typstCanvasImageHeight}>
                  <NumberField
                     value={leaf.imageHeight ?? null}
                     min={0}
                     integer
                     allowEmpty
                     liveCommit
                     placeholder={t.typstCanvasImageHeightAuto}
                     ariaLabel={t.typstCanvasImageHeight}
                     invalidHint={t.fieldNotANumber}
                     onCommit={next => operations.patchLeaf({ imageHeight: next !== null && next > 0 ? next : undefined }, 'imageHeight')}
                     className="w-full"
                  />
               </InspectorField>
               <InspectorField label={t.typstCanvasImageCaption}>
                  <input
                     type="text"
                     value={leaf.caption ?? ''}
                     onChange={event => {
                        const next = event.target.value
                        operations.patchLeaf({ caption: next === '' ? undefined : next }, 'caption')
                     }}
                     className={INPUT_CLASS}
                  />
               </InspectorField>
            </>
         )}
         <InspectorField label={t.typstCanvasAnchor}>
            <input
               type="text"
               value={leaf.handle ?? ''}
               spellCheck={false}
               placeholder={t.typstCanvasAnchorPlaceholder}
               onChange={event => {
                  const next = event.target.value.trim()
                  operations.patchLeaf({ handle: next === '' ? undefined : next }, 'handle')
               }}
               className={INPUT_CLASS}
            />
         </InspectorField>
      </>
   )
}

// #########
// # GRIDS #
// #########

function GridInspector({ grid, operations }: { grid: GridNode; operations: NodeOperations }) {
   const { t } = useLang()
   const split = twoColumnSplit(grid)
   if (split === null) return null
   return (
      <InspectorField label={`${t.typstCanvasContainerRatio} (${split}%)`}>
         <Slider
            value={split}
            min={10}
            max={90}
            step={5}
            ariaLabel={t.typstCanvasContainerRatio}
            onChange={next => operations.patchNode('grid', { columns: splitTracks(next) }, 'columns')}
            className="w-full"
         />
      </InspectorField>
   )
}

// ###########
// # REPEATS #
// ###########

/** A table whose row repeats: which row, over which array and how many items the sample holds, and the way
 *  back to a static row. */
function RepeatsField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   const chips = useFieldChips()
   const repeat = useTableRepeat(table.id)
   const binding = repeat.repeating
   if (binding === null || binding.repeat === undefined) return null
   const array = binding.repeat
   const summary = t.typstRepeatSummary
      .replace('{row}', String(displayedRowNumber(table, binding.row)))
      .replace('{count}', String(chips?.itemCount(array) ?? 0))
   const [before, after = ''] = summary.split('{array}')
   return (
      <div className="flex flex-col gap-1">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{t.typstRepeatField}</span>
         <div className="flex items-start gap-2 text-xs leading-[17px] text-text">
            <Repeat size={13} className="mt-px shrink-0 text-data" />
            <span>{before}<b className="font-mono font-medium text-data">{array}</b>{after}</span>
         </div>
         <div>
            <Button variant="ghost" size="sm" onClick={repeat.stopRepeating}><X size={13} />{t.typstRepeatStop}</Button>
         </div>
      </div>
   )
}

// ##########
// # FIELDS #
// ##########

interface InspectorFieldProps {
   label:    string
   children: ReactNode
}

function InspectorField({ label, children }: InspectorFieldProps) {
   return (
      <label className="flex flex-col gap-1">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{label}</span>
         {children}
      </label>
   )
}
