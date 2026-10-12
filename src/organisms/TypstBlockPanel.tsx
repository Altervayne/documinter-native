// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { MousePointerClick, AlignLeft, AlignCenter, AlignRight, Anchor, FileDigit, Frame, Grid2x2, LayoutTemplate, Repeat, Rows3, Table, X } from 'lucide-react'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../types'
import type { NodeOperations } from '../hooks/useTypstNodeOperations'
import type { NodeHome } from '../lib/typst/nodeHome'
import type { BlockNode, FlowNode, NodeId, PageNumberNode, PlacedNode, TypstDocument } from '../lib/typst/model/types'
import type { PageNumberStyle } from '../lib/format'
import type { T } from '../lib/i18n'

// -- Lib / Context / Hook Imports --
import { mergeRuns } from '../lib/inline'
import { blockKindLabel, kindOfNode, nodeDisplayName } from '../lib/typst/blockKinds'
import { nodeHome } from '../lib/typst/nodeHome'
import { nodeRuleEntries } from '../lib/typst/rules/ruleTargets'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../hooks/useTypstNodeOperations'
import { useTableRepeat } from '../hooks/useTableRepeat'
import { displayedRowNumber, tableSizeLabel, tableSizeOf } from '../lib/typst/press/dataLabels'
import { storedWidthPercent } from '../lib/typst/widthResize'
import { useFieldChips } from '../contexts/FieldChipContext'
import { imageFrameHolding } from '../lib/typst/model/placedOperations'
import { contentAlignOf, contentAlignReach } from '../lib/typst/model/placedContentAlign'
import { cellAlignOf, cellOfNode } from '../lib/typst/model/cellAlign'
import { anchoredRunOf, anchorOf } from '../lib/typst/model/placedAnchors'
import { movableTargetOf } from '../lib/typst/editPermissions'
import { findNode } from '../lib/typst/model/nodeIndex'
import { isSlotEligible } from '../lib/typst/model/slotSetting'
import { loneTextBlockOf, placedOwnName } from '../lib/typst/model/placedName'
import { canvasModeOf, templateEntryOf } from '../lib/typst/templateMode'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { NumberField } from '../atoms/NumberField'
import { TypstBlockIcon } from '../atoms/TypstBlockIcon'
import { RuleIndicator } from '../molecules/RuleIndicator'
import { TypstAnchoredItemsField } from './TypstAnchoredItemsField'
import { TypstColumnAlignField } from './TypstColumnAlignField'
import { TypstColumnWidthsField } from './TypstColumnWidthsField'
import { TypstGridCellSection } from './TypstGridCellSection'
import { TypstGridInspector } from './TypstGridInspector'
import { TypstImageFitField } from './TypstImageFitField'
import { TypstTableHeaderField } from './TypstTableHeaderField'
import { TypstTableLinesField } from './TypstTableLinesField'
import { TypstContentField } from './TypstContentField'
import { TypstPlacedInspector } from './TypstPlacedInspector'
import { TypstPositionField } from './TypstPositionField'
import { TypstSlotFields } from './TypstSlotFields'
import { TypstTemplateFilledFields } from './TypstTemplateFilledFields'
import { TypstTemplateItemFields } from './TypstTemplateItemFields'
import { TypstTemplateSettings } from './TypstTemplateSettings'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { TypstPanelNote } from '../molecules/TypstPanelNote'
import { TypstPanelSection } from '../molecules/TypstPanelSection'
import { HiddenInSampleLine } from './TypstRules/HiddenInSampleLine'
import { NodeRulesFields } from './TypstRules/NodeRulesFields'

// #############
// # CONSTANTS #
// #############

const INPUT_CLASS = 'w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60'

const CONTENT_CLASS = 'min-h-[4rem] w-full rounded-md border border-border bg-el px-2 py-1.5 text-xs leading-relaxed text-text outline-none focus:border-accent/60'

const TITLE_LENGTH = 60

// ###########
// # HELPERS #
// ###########

/** A leaf's alignment in the panel. */
type LeafAlign = NonNullable<BlockNode['align']>

/** A slot block's placeholder for its content field, null when it sets none. */
function slotPlaceholderOf(leaf: BlockNode): string | null {
   const placeholder = leaf.slot?.placeholder.trim() ?? ''
   return placeholder === '' ? null : placeholder
}

/** The placed frame whose Align content places a node's lines, null outside one (or in an image frame). */
function aligningFrameOf(document: TypstDocument, nodeId: NodeId): PlacedNode | null {
   const frameId = movableTargetOf(document, nodeId)
   const frame = frameId === null ? undefined : findNode(document, frameId)?.node
   return frame?.kind === 'placed' && contentAlignReach(frame) !== 'none' ? frame : null
}

/** The header's name, as Structure shows it: a placed item's label (its lone slot's label while that block is a
 *  slot), else the name of the text block it holds alone, else the node's own name. */
function headerName(node: FlowNode, spoken: BlockNode | null, t: T): string {
   const ownName = placedOwnName(node)
   if (ownName !== '') return ownName.slice(0, TITLE_LENGTH)
   return nodeDisplayName(spoken ?? node, t, TITLE_LENGTH)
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

/** The Block dock panel of a Typst document: the selected node's editable properties, in sections. The header names
 *  the node's kind and the node itself. A text block opens with its Fill-in slot section; then comes the node's own
 *  section, titled by its kind: a text leaf's text (the structured leaves are edited in their window), a leaf's
 *  layout and spacing, an image's size and caption, a table's column widths, header row and lines, and its anchor;
 *  the title its text; a grid its columns, gap and vertical alignment; a page number its style; then the items
 *  anchored to it and its rules; a node in a grid cell then has its Grid cell section. A placed item has its Page
 *  item (or Placed item) section: Position, lock, pages, layer, geometry and rules, then its Frame section; one
 *  holding a single text block speaks for both, the block's section above the item's. A node inside a page item or a band shows the page template fields after its own
 *  section. Lives on and the notes close the panel. Outside template mode, page template content shows only what
 *  filling it allows; with nothing selected in template mode the panel shows the template's own settings. On a
 *  document filled from data, every node also shows its visibility, its style rules and the rules inside it, the
 *  header carries its indicator chip, and a line says when the active sample hides it. */
export function TypstBlockPanel() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(editing.selectedId)
   const chips = useFieldChips()

   if (operations === null && editing.templateMode !== null) return <TypstTemplateSettings masterId={editing.templateMode} />
   if (operations === null) {
      return (
         <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
            <MousePointerClick size={20} className="text-muted/40" />
            <span className="text-xs text-muted/60">{t.typstCanvasInspectorEmpty}</span>
         </div>
      )
   }

   const { node } = operations.location
   const isFlowItem = node.kind === 'placed' && operations.location.region === 'flow'
   const isPageItem = node.kind === 'placed' && operations.location.parent.kind === 'masterRegion'
   const isTemplateContent = operations.location.region !== 'flow'
   const isFilled = isTemplateContent && canvasModeOf(editing.templateMode) === 'content'
   // A placed item that moves with the text says where it lives through its anchor.
   const home = isFlowItem ? null : nodeHome(editing.document, node.id)
   const entry = isTemplateContent ? templateEntryOf(editing.document, node.id) : null
   const openEditorBeside = (nodeId: NodeId, anchor: HTMLElement): void => editing.openEditor({ nodeId, anchorRect: anchor.getBoundingClientRect() })
   const backToFlow = isFlowItem && editing.positionNote?.kind === 'flow' && editing.positionNote.itemId === node.id ? editing.positionNote : null
   const backAnchorId = backToFlow === null ? null : anchorOf(editing.document, node.id)
   const backAnchor = backAnchorId === null ? undefined : findNode(editing.document, backAnchorId)?.node
   // The panel speaks for the node, or for a placed item and the one text block it holds.
   const spoken = loneTextBlockOf(node)
   const kind = kindOfNode(spoken ?? node)
   const kindLabel = blockKindLabel(kind, t)
   const slotLeaf = spoken ?? (isSlotEligible(node) ? node : null)
   const hasRules = chips?.hasFields === true
   // A page break, text columns or a raw block has no fields of its own: its section shows only when it has some.
   const hasBareSection = (node.kind === 'columns' || node.kind === 'raw' || node.kind === 'break')
      && (anchoredRunOf(editing.document, node.id).length > 0 || (hasRules && node.kind !== 'break'))

   return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
         <div className="shrink-0 border-b border-border px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-muted/60">
               <TypstBlockIcon kind={kind} size={12} className="shrink-0 text-accent" />
               <span className="truncate">{kindLabel}</span>
            </div>
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
               <span className="min-w-0 truncate text-sm font-semibold text-text">{headerName(node, spoken, t)}</span>
               {hasRules && <RuleIndicator entries={nodeRuleEntries(node)} />}
            </div>
         </div>
         {hasRules && <HiddenInSampleLine nodeId={node.id} />}

         {isFilled ? (
            <div className="flex flex-col gap-4 px-3 py-3">
               <TypstTemplateFilledFields nodeId={node.id} onOpenEditor={openEditorBeside} />
               {home !== null && <LivesOnField home={home} />}
            </div>
         ) : (
            <div className="flex flex-col gap-4 px-3 py-3">
               {slotLeaf !== null && <TypstSlotFields key={slotLeaf.id} leaf={slotLeaf} />}

               {spoken !== null && (
                  <TypstPanelSection title={kindLabel}>
                     <LeafInspector key={spoken.id} leaf={spoken} />
                  </TypstPanelSection>
               )}
               {node.kind === 'block' && (
                  <TypstPanelSection title={kindLabel}>
                     <LeafInspector key={node.id} leaf={node} />
                     <TypstAnchoredItemsField nodeId={node.id} />
                  </TypstPanelSection>
               )}
               {node.kind === 'title' && (
                  <TypstPanelSection title={kindLabel}>
                     <TypstContentField
                        key={node.id}
                        nodeId={node.id}
                        field={{ kind: 'title' }}
                        content={node.richText}
                        onCommit={richText => operations.patchNode('title', { richText: titleText(richText) }, 'richText')}
                        placeholder={t.typstCanvasContentPlaceholder}
                        singleLine
                        className={INPUT_CLASS}
                     />
                     <TypstAnchoredItemsField nodeId={node.id} />
                     <NodeRulesFields node={node} />
                  </TypstPanelSection>
               )}
               {node.kind === 'grid' && (
                  <TypstPanelSection title={kindLabel}>
                     <TypstGridInspector key={node.id} grid={node} operations={operations} />
                     <TypstAnchoredItemsField nodeId={node.id} />
                     <NodeRulesFields node={node} />
                  </TypstPanelSection>
               )}
               {node.kind === 'pageNumber' && (
                  <TypstPanelSection title={kindLabel}>
                     <PageNumberField node={node} operations={operations} />
                  </TypstPanelSection>
               )}
               {hasBareSection && (
                  <TypstPanelSection title={kindLabel}>
                     <TypstAnchoredItemsField nodeId={node.id} />
                     <NodeRulesFields node={node} />
                  </TypstPanelSection>
               )}
               <TypstGridCellSection nodeId={node.id} />

               {node.kind === 'placed' && (isFlowItem || isPageItem) && (
                  <TypstPlacedInspector key={node.id} node={node}>
                     {isFlowItem && <TypstPositionField itemId={node.id} isOnPage={false} />}
                     {isPageItem && <TypstTemplateItemFields nodeId={node.id} onOpenEditor={openEditorBeside} />}
                  </TypstPlacedInspector>
               )}
               {node.kind === 'placed' && !isFlowItem && !isPageItem && <NodeRulesFields node={node} />}
               {isTemplateContent && !isPageItem && <TypstTemplateItemFields nodeId={node.id} onOpenEditor={openEditorBeside} asSection />}

               {backToFlow !== null && backAnchor !== undefined && (
                  <TypstPanelNote icon={<Anchor size={13} />}>
                     {t.typstPlacedBackToFlow.replace('{page}', String(backToFlow.page + 1)).replace('{name}', () => nodeDisplayName(backAnchor, t, TITLE_LENGTH))}
                  </TypstPanelNote>
               )}
               {home !== null && <LivesOnField home={home} />}
               {isPageItem && entry?.showsOn === 'following' && (
                  <TypstPanelNote icon={<LayoutTemplate size={13} />}>{t.typstPlacedFollowingNote}</TypstPanelNote>
               )}
               {isTemplateContent && <TypstPanelNote icon={<LayoutTemplate size={13} />}>{t.typstTemplateAppliesNote}</TypstPanelNote>}
            </div>
         )}
      </div>
   )
}

// ###############
// # PAGE NUMBER #
// ###############

const PAGE_NUMBER_STYLES: readonly PageNumberStyle[] = ['plain', 'page', 'slash', 'pageOf', 'dashes']

function pageNumberStyleLabel(style: PageNumberStyle, t: T): string {
   switch (style) {
      case 'plain':  return t.pageNumberStylePlain
      case 'page':   return t.pageNumberStylePage
      case 'slash':  return t.pageNumberStyleSlash
      case 'pageOf': return t.pageNumberStylePageOf
      case 'dashes': return t.pageNumberStyleDashes
   }
}

/** A page number's one field, how it reads, over the styles the app has everywhere. */
function PageNumberField({ node, operations }: { node: PageNumberNode; operations: NodeOperations }) {
   const { t } = useLang()
   return (
      <>
         <InspectorField label={t.formatPageNumberStyle}>
            <SegmentedIconToggle<PageNumberStyle>
               options={PAGE_NUMBER_STYLES.map(style => ({ value: style, label: pageNumberStyleLabel(style, t) }))}
               value={node.style}
               onChange={style => operations.patchNode('pageNumber', { style }, 'style')}
               ariaLabel={t.formatPageNumberStyle}
            />
         </InspectorField>
         <TypstPanelNote icon={<FileDigit size={13} />}>{t.typstPageNumberNote}</TypstPanelNote>
      </>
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

/** A leaf's own fields, in its section of the Block panel. A text block in a grid cell or a placed frame with no
 *  alignment of its own follows the cell's or the frame's Align content (a cell with no side of its own passes the
 *  frame's on): the toggle shows the side its lines take and says so, and once it is set a Follow the cell or Follow
 *  the frame action unsets it again. */
function LeafInspector({ leaf }: { leaf: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(leaf.id)
   if (operations === null) return null
   const width = leaf.blockWidth ?? 100
   const cellHome = isSlotEligible(leaf) ? cellOfNode(editing.document, leaf.id) : null
   const frameAround = isSlotEligible(leaf) ? aligningFrameOf(editing.document, leaf.id) : null
   const alignCell = cellHome !== null && (cellHome.cell.align !== undefined || frameAround === null) ? cellHome : null
   const alignFrame = alignCell === null ? frameAround : null
   const followsFrame = alignFrame !== null && leaf.align === undefined
   const followsCell = alignCell !== null && leaf.align === undefined
   const followed = alignCell !== null ? cellAlignOf(alignCell.cell, alignCell.grid).horizontal : alignFrame !== null ? contentAlignOf(alignFrame).horizontal : 'left'
   const align = leaf.align ?? (leaf.type === 'image' ? 'center' : followed)
   // An image alone in a placed frame fills it: its own size, alignment and spacing do nothing there.
   const frame = leaf.type === 'image' ? imageFrameHolding(editing.document, leaf.id) : null

   return (
      <>
         {isSlotEligible(leaf) && (
            <TypstContentField
               nodeId={leaf.id}
               field={{ kind: 'richText' }}
               content={leaf.richText ?? []}
               onCommit={richText => operations.patchText({ richText })}
               placeholder={slotPlaceholderOf(leaf) ?? t.typstCanvasContentPlaceholder}
               className={CONTENT_CLASS}
            />
         )}
         {leaf.type === 'table' && <RepeatsField table={leaf} />}
         {leaf.type === 'table' && <TableSizeField table={leaf} />}
         {leaf.type === 'table' && <TypstColumnAlignField table={leaf} />}
         {leaf.type === 'table' && <TypstColumnWidthsField nodeId={leaf.id} hint={t.typstColumnWidthsHint} />}
         {leaf.type === 'table' && <TypstTableHeaderField table={leaf} />}
         {leaf.type === 'table' && <TypstTableLinesField table={leaf} />}
         <NodeRulesFields node={leaf} />
         {frame !== null && <TypstImageFitField frame={frame} />}
         {frame === null && (
            <>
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
               <TypstInspectorField label={t.typstCanvasImageAlign} help={followsFrame ? t.typstAlignFollowsFrame : followsCell ? t.typstAlignFollowsCell : undefined}>
                  <SegmentedIconToggle<LeafAlign>
                     options={[
                        { value: 'left',   label: t.typstCanvasAlignLeft,   icon: <AlignLeft size={13} /> },
                        { value: 'center', label: t.typstCanvasAlignCenter, icon: <AlignCenter size={13} /> },
                        { value: 'right',  label: t.typstCanvasAlignRight,  icon: <AlignRight size={13} /> },
                     ]}
                     value={align}
                     onChange={value => operations.patchLeaf({ align: value }, 'align')}
                     ariaLabel={t.typstCanvasImageAlign}
                  />
                  {alignFrame !== null && !followsFrame && (
                     <div>
                        <Button variant="ghost" size="sm" onClick={() => operations.patchLeaf({ align: undefined }, 'align')}>
                           <Frame size={13} />{t.typstAlignFollowFrame}
                        </Button>
                     </div>
                  )}
                  {alignCell !== null && !followsCell && (
                     <div>
                        <Button variant="ghost" size="sm" onClick={() => operations.patchLeaf({ align: undefined }, 'align')}>
                           <Grid2x2 size={13} />{t.typstAlignFollowCell}
                        </Button>
                     </div>
                  )}
               </TypstInspectorField>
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
            </>
         )}
         {leaf.type === 'image' && (
            <>
               {frame === null && (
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
               )}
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
      .replace('{row}', String(displayedRowNumber(binding.row)))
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

/** The table's size: its columns and data rows, the header row named apart. */
function TableSizeField({ table }: { table: BlockNode }) {
   const { t } = useLang()
   return (
      <div className="flex flex-col gap-1" data-table-size="">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{t.typstCatalogTable}</span>
         <div className="flex items-center gap-1.5 text-xs text-text">
            <Table size={13} className="shrink-0 text-muted" />
            <span className="min-w-0 truncate">{tableSizeLabel(tableSizeOf(table), t)}</span>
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
