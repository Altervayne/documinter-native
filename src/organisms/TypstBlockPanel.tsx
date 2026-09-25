// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { MousePointerClick, AlignLeft, AlignCenter, AlignRight, Grid2x2, LayoutTemplate, Rows3 } from 'lucide-react'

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
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../hooks/useTypstNodeOperations'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { RichEditable } from '../atoms/RichEditable'
import { TypstBlockIcon } from '../atoms/TypstBlockIcon'

// #############
// # CONSTANTS #
// #############

// The leaf types whose single rich text is edited here; structured leaves are edited in their window.
const TEXT_LEAF_TYPES: ReadonlySet<string> = new Set(['p', 'h2', 'h3', 'h4', 'callout'])

const INPUT_CLASS = 'w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60'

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
 *  Everything else a leaf holds is edited in its editor window. */
export function TypstBlockPanel() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(editing.selectedId)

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
            <div className="mt-0.5 truncate text-sm font-semibold text-text">{nodeTitle(node, t)}</div>
         </div>

         <div className="flex flex-col gap-4 px-3 py-3">
            {home !== null && <LivesOnField home={home} />}
            {node.kind === 'block' && <LeafInspector key={node.id} leaf={node} operations={operations} />}
            {node.kind === 'title' && (
               <InspectorField label={t.typstCanvasContent}>
                  <RichEditable
                     key={node.id}
                     content={node.richText}
                     onCommit={richText => operations.patchNode('title', { richText: titleText(richText) }, 'richText')}
                     placeholder={t.typstCanvasContentPlaceholder}
                     singleLine
                     spellCheck
                     className="w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60"
                  />
               </InspectorField>
            )}
            {node.kind === 'slot' && (
               <InspectorField label={t.typstCanvasContent}>
                  <RichEditable
                     key={node.id}
                     content={node.richText}
                     onCommit={richText => operations.patchNode('slot', { richText }, 'richText')}
                     placeholder={node.placeholder}
                     spellCheck
                     className="min-h-[4rem] w-full rounded-md border border-border bg-el px-2 py-1.5 text-xs leading-relaxed text-text outline-none focus:border-accent/60"
                  />
               </InspectorField>
            )}
            {node.kind === 'grid' && <GridInspector grid={node} operations={operations} />}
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
            <InspectorField label={t.typstCanvasContent}>
               {/* An app field, not the page: the text commits on blur and the page recompiles. */}
               <RichEditable
                  content={leaf.richText ?? []}
                  onCommit={richText => operations.patchText({ richText })}
                  placeholder={t.typstCanvasContentPlaceholder}
                  spellCheck
                  className="min-h-[4rem] w-full rounded-md border border-border bg-el px-2 py-1.5 text-xs leading-relaxed text-text outline-none focus:border-accent/60"
               />
            </InspectorField>
         )}
         <InspectorField label={`${t.typstCanvasWidth} (${width}%)`}>
            <input
               type="range"
               min={10}
               max={100}
               step={5}
               value={width}
               onChange={event => {
                  const next = Number.parseInt(event.target.value, 10)
                  operations.patchLeaf({ blockWidth: next >= 100 ? undefined : next }, 'blockWidth')
               }}
               className="w-full accent-accent"
            />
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
            <input
               type="number"
               min={0}
               step={0.25}
               value={leaf.spaceAbove ?? ''}
               placeholder={t.typstCanvasImageHeightAuto}
               onChange={event => {
                  const parsed = Number.parseFloat(event.target.value)
                  operations.patchLeaf({ spaceAbove: Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined }, 'spaceAbove')
               }}
               className={INPUT_CLASS}
            />
         </InspectorField>
         <InspectorField label={t.typstCanvasSpaceBelow}>
            <input
               type="number"
               min={0}
               step={0.25}
               value={leaf.spaceBelow ?? ''}
               placeholder={t.typstCanvasImageHeightAuto}
               onChange={event => {
                  const parsed = Number.parseFloat(event.target.value)
                  operations.patchLeaf({ spaceBelow: Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined }, 'spaceBelow')
               }}
               className={INPUT_CLASS}
            />
         </InspectorField>
         {leaf.type === 'image' && (
            <>
               <InspectorField label={t.typstCanvasImageHeight}>
                  <input
                     type="number"
                     min={0}
                     value={leaf.imageHeight ?? ''}
                     placeholder={t.typstCanvasImageHeightAuto}
                     onChange={event => {
                        const parsed = Number.parseInt(event.target.value, 10)
                        operations.patchLeaf({ imageHeight: Number.isFinite(parsed) && parsed > 0 ? parsed : undefined }, 'imageHeight')
                     }}
                     className={INPUT_CLASS}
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
         <input
            type="range"
            min={10}
            max={90}
            step={5}
            value={split}
            onChange={event => operations.patchNode('grid', { columns: splitTracks(Number.parseInt(event.target.value, 10)) }, 'columns')}
            className="w-full accent-accent"
         />
      </InspectorField>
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
