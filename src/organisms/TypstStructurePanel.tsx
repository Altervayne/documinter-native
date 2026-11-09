// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent as ReactMouseEvent } from 'react'

// -- Icon Imports --
import { ChevronDown, ChevronRight, Copy, File, FileText, LayoutTemplate, Minus, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { StructureLine, StructureRow, StructureTag, StructureTemplate, StructureTemplateSection } from '../lib/typst/structureTree'
import type { RuleEntry } from '../lib/typst/rules/ruleTargets'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'
import type { ItemsHidden } from '../lib/typst/press/hiddenNodes'
import type { T } from '../lib/i18n'
import type { NodeMenuRequest } from './TypstNodeMenu'

// -- Lib / Context Imports --
import { selectedIconClassName, selectedRowClassName } from '../lib/selectedRow'
import { blockKindLabel } from '../lib/typst/blockKinds'
import { buildStructureTree, visibleStructureLines } from '../lib/typst/structureTree'
import { paperTag, showsOnLabel } from '../lib/typst/templateWords'
import { nodesHiddenInActiveSample, nodesHiddenInSomeItems } from '../lib/typst/press/hiddenNodes'
import { repeatCountsOf, treeLinesOf } from '../lib/typst/press/repeatChrome'
import { tableSizeLabel } from '../lib/typst/press/dataLabels'
import { findNode } from '../lib/typst/model/nodeIndex'
import { nodeRuleEntries } from '../lib/typst/rules/ruleTargets'
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useLengthFormat } from '../hooks/useLengthFormat'
import { useTypstDocument, useTypstEditingActions, useTypstTabState } from '../contexts/TypstEditingContext'
import { useTypstClipboardKeys } from '../hooks/useTypstClipboardKeys'
import { useTypstDeleteKey } from '../hooks/useTypstDeleteKey'
import { useStoredChoice } from '../hooks/useStoredChoice'
import { useStructureFolds } from '../hooks/useStructureFolds'
import { STRUCTURE_FOLDS_CHOICE } from '../lib/panelSettings'

// -- Component Imports --
import { TypstBlockIcon } from '../atoms/TypstBlockIcon'
import { RuleIndicator } from '../molecules/RuleIndicator'
import { TypstNodeMenu } from './TypstNodeMenu'

// #############
// # CONSTANTS #
// #############

// A nested row steps in by this much per level, so a grid's content reads as inside its grid.
const INDENT_PX = 18

// The rules of a row carrying none, one array for every such row so its props stay the same from edit to edit.
const NO_RULES: readonly RuleEntry[] = []

// ###########
// # HELPERS #
// ###########

/** Scrolls the least needed to show `target` inside `scroller`, never moving the panels around it. */
function scrollIntoViewWithin(scroller: HTMLElement, target: Element): void {
   const scrollerRect = scroller.getBoundingClientRect()
   const targetRect = target.getBoundingClientRect()
   if (targetRect.top < scrollerRect.top) scroller.scrollTop -= scrollerRect.top - targetRect.top
   else if (targetRect.bottom > scrollerRect.bottom) scroller.scrollTop += targetRect.bottom - scrollerRect.bottom
}

function tagLabel(tag: StructureTag, t: T): string {
   switch (tag) {
      case 'placed': return t.typstStructureTagPlaced
      case 'slot':   return t.typstStructureTagSlot
      case 'grid':   return t.typstStructureTagGrid
      case 'repeats': return t.typstStructureTagRepeat
      case 'noArray': return t.typstRepeatNoArray
   }
}

/** The tag after a row's label: a data tag reads in violet, a warning in yellow behind its sign. The row takes it
 *  field by field, so an unchanged tag keeps the row's props as they were. */
interface RowTag {
   text:       string
   isData:     boolean
   isWarning?: boolean
}

/** A row's tag: in how many items a node of a template is hidden, a Repeat with a copy taller than a page in the
 *  page's last compile ("Too tall in this sample"), how many copies of a Repeat print ("6", or "3/6" with a filter),
 *  how many rows a repeated grid row prints, how many lines a table printing a tree prints ("Nested 14"), else the tag
 *  of its kind. */
function rowTagOf(row: StructureRow, hiddenSome: ItemsHidden | undefined, isTooTall: boolean, document: TypstDocument, t: T): RowTag | null {
   if (hiddenSome !== undefined) return { text: t.typstHiddenInSome.replace('{hidden}', String(hiddenSome.hidden)).replace('{count}', String(hiddenSome.of)), isData: true }
   if (isTooTall) return { text: t.typstTooTallTag, isData: false, isWarning: true }
   if (row.tag === null) return null
   const tree = row.tag === 'repeats' ? treeLinesOf(document, row.nodeId) : null
   if (tree !== null) return { text: `${t.typstTreeTagNested} ${tree.printed}`, isData: true }
   const label = tagLabel(row.tag, t)
   const counts = row.repeatArray === null ? null : repeatCountsOf(document, row.nodeId)
   if (counts === null) return { text: label, isData: row.tag === 'repeats' }
   if (row.kind === 'repeat') return { text: counts.printed === counts.total ? String(counts.total) : `${counts.printed}/${counts.total}`, isData: true }
   return { text: `${label} ${counts.printed}`, isData: true }
}

// #############
// # COMPONENT #
// #############

/** The Structure panel of a Typst document: the page templates, each with its items in three sections by the
 *  pages they print on, then the main flow in reading order, nested nodes stepped in under their grid, columns or
 *  placed parent. A click on a flow row selects the node and brings it into view on the page (a node that prints
 *  nothing yet, an empty paragraph, is reachable here), leaving template mode; a click on a template's name opens
 *  it in template mode with nothing selected (its settings), on a template row with that node selected. A
 *  double-click opens a leaf's editor window, a right-click the node's menu; Delete removes the selected node where
 *  its mode allows. A section's chevron folds it; a Repeat's or a repeated grid row's folds the blocks of its
 *  template under it (open by default, kept for the session). */
export function TypstStructurePanel() {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const document = useTypstDocument()
   const editing = useTypstTabState()
   const actions = useTypstEditingActions()
   const tree = buildStructureTree(document)
   const hidden = nodesHiddenInActiveSample(document)
   const hiddenSome = nodesHiddenInSomeItems(document)
   const tooTall = new Set((editing.canvasFacts?.tooTallCopies ?? []).map(fact => fact.holderId))
   const tagOfRow = (row: StructureRow) => rowTagOf(row, hiddenSome.get(row.nodeId), tooTall.has(row.nodeId), document, t)
   const chips = useFieldChips()
   // Every node carrying a rule, on it or inside it, shows the indicator chip after its label.
   const rulesOf = (nodeId: NodeId): readonly RuleEntry[] => {
      if (chips?.hasFields !== true) return NO_RULES
      const node = findNode(document, nodeId)?.node
      const entries = node === undefined ? NO_RULES : nodeRuleEntries(document, node)
      return entries.length === 0 ? NO_RULES : entries
   }
   const [collapsedSections, setCollapsedSections] = useStoredChoice(STRUCTURE_FOLDS_CHOICE)
   const folds = useStructureFolds()
   const scrollRef = useRef<HTMLDivElement>(null)
   const [menu, setMenu] = useState<NodeMenuRequest | null>(null)

   // The panel holds focus once a row is clicked, so Delete reaches its key handler: a clicked row button does
   // not take focus on every platform, and it goes away with its node.
   function selectRow(nodeId: NodeId): void {
      scrollRef.current?.focus({ preventScroll: true })
      actions.reveal(nodeId)
   }
   function selectAfterRemoval(nodeId: NodeId | null): void {
      if (nodeId === null) actions.select(null)
      else actions.reveal(nodeId)
   }
   const handleDeleteKey = useTypstDeleteKey(selectAfterRemoval)
   const handleClipboardKeys = useTypstClipboardKeys(selectAfterRemoval)
   function handleKeyDown(event: KeyboardEvent<HTMLElement>): void {
      if (!handleClipboardKeys(event)) handleDeleteKey(event)
   }

   // A node selected on the page or in another panel brings its row into view here too.
   const { selectedId } = editing
   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null || selectedId === null) return
      const row = scroller.querySelector(`[data-structure-row="${CSS.escape(selectedId)}"]`)
      if (row !== null) scrollIntoViewWithin(scroller, row)
   }, [selectedId])

   function toggleSection(key: string): void {
      setCollapsedSections(current => {
         const next = new Set(current)
         if (next.has(key)) next.delete(key)
         else next.add(key)
         return next
      })
   }

   function openTemplate(masterId: NodeId): void {
      scrollRef.current?.focus({ preventScroll: true })
      if (editing.templateMode === masterId) actions.select(null)
      else actions.enterTemplate(masterId)
   }

   /** A click on a row: a flow row selects its node, a template row (`masterId` set) opens its template first. */
   function selectFromRow(nodeId: NodeId, masterId: NodeId | null): void {
      if (masterId !== null && editing.templateMode !== masterId) actions.enterTemplate(masterId, nodeId)
      selectRow(nodeId)
   }

   /** A right-click on a row does what its click does (a template row opens its template), then opens the node's
    *  menu, built in the mode that click leaves. */
   function openMenu(event: ReactMouseEvent<HTMLElement>, nodeId: NodeId, masterId: NodeId | null): void {
      event.preventDefault()
      selectFromRow(nodeId, masterId)
      setMenu({ nodeId, surface: 'structure', sub: {}, point: { x: event.clientX, y: event.clientY }, anchorRect: event.currentTarget.getBoundingClientRect() })
   }

   function openEditor(row: StructureRow, anchor: HTMLElement): void {
      if (row.hasEditorWindow) actions.openEditor({ nodeId: row.nodeId, anchorRect: anchor.getBoundingClientRect() })
   }

   function sectionRows(template: StructureTemplate, section: StructureTemplateSection) {
      if (section.rows.length === 0) {
         return (
            <div className="flex h-7 items-center gap-1.5 pl-1 text-xs italic text-muted">
               <Minus size={13} className="shrink-0 text-faint" />
               <span>{t.typstStructureEmptySection}</span>
            </div>
         )
      }
      return visibleStructureLines(section.rows, folds.folded).map(line => rowButton(line, template.masterId))
   }

   /** A row of the panel. Its handlers take the row's node, so a row whose node, state and tag did not change gets
    *  the props it had. */
   function rowButton({ row, isFoldable, isFolded }: StructureLine, masterId: NodeId | null) {
      const tag = tagOfRow(row)
      return (
         <StructureRowButton
            key={row.nodeId}
            row={row}
            masterId={masterId}
            isHidden={hidden.has(row.nodeId)}
            tagText={tag?.text ?? null}
            isDataTag={tag?.isData === true}
            isWarningTag={tag?.isWarning === true}
            rules={rulesOf(row.nodeId)}
            isSelected={editing.selectedId === row.nodeId}
            isFoldable={isFoldable}
            isFolded={isFolded}
            onToggleFold={folds.toggle}
            onSelect={selectFromRow}
            onOpen={openEditor}
            onContextMenu={openMenu}
         />
      )
   }

   return (
      <div ref={scrollRef} tabIndex={-1} onKeyDown={handleKeyDown} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2 outline-none">
         {tree.templates.length > 0 && <GroupLabel text={t.typstStructurePageTemplates} />}
         {tree.templates.map(template => {
            const isOpen = editing.templateMode === template.masterId
            return (
               <div key={template.masterId} className="flex flex-col">
                  <button
                     type="button"
                     onClick={() => openTemplate(template.masterId)}
                     title={t.typstStructureOpenTemplate}
                     className={`flex h-7 w-full shrink-0 items-center gap-1.5 rounded-md pl-1 pr-1 text-left text-xs transition-colors cursor-pointer ${
                        isOpen && editing.selectedId === null ? '' : 'font-medium text-text'
                     } ${selectedRowClassName(isOpen && editing.selectedId === null, { bar: true })}`}
                  >
                     <LayoutTemplate size={13} className={`shrink-0 ${isOpen ? 'text-template' : 'text-faint'}`} />
                     <span className="min-w-0 flex-1 truncate">{template.name}</span>
                     <span className="mr-1 shrink-0 rounded bg-control px-1.5 py-px font-mono text-[0.6rem] font-semibold text-muted">{paperTag(template.paper, template.landscape, t, lengthFormat)}</span>
                  </button>
                  <div className="mb-1.5 ml-[18px] flex flex-col">
                     {template.sections.map(section => {
                        const key = `${template.masterId}:${section.showsOn}`
                        const isCollapsed = collapsedSections.has(key)
                        const Icon = section.showsOn === 'every' ? Copy : section.showsOn === 'first' ? File : FileText
                        return (
                           <div key={key} className="flex flex-col">
                              <button
                                 type="button"
                                 onClick={() => toggleSection(key)}
                                 title={t.typstStructureToggleTemplate}
                                 aria-expanded={!isCollapsed}
                                 className="mb-0.5 flex h-8 items-center gap-1 rounded-md pl-0.5 text-left text-xs font-medium text-text transition-colors hover:bg-hover cursor-pointer"
                              >
                                 {isCollapsed
                                    ? <ChevronRight size={14} className="shrink-0 text-faint" />
                                    : <ChevronDown size={14} className="shrink-0 text-faint" />}
                                 <Icon size={13} className="shrink-0 text-faint" />
                                 <span className="min-w-0 flex-1 truncate">{showsOnLabel(section.showsOn, t)}</span>
                              </button>
                              {!isCollapsed && <div className="mb-1.5 ml-5 flex flex-col">{sectionRows(template, section)}</div>}
                           </div>
                        )
                     })}
                  </div>
               </div>
            )
         })}

         <GroupLabel text={t.typstStructureFlow} />
         {visibleStructureLines(tree.flow, folds.folded).map(line => rowButton(line, null))}
         {menu !== null && <TypstNodeMenu request={menu} onClose={() => setMenu(null)} />}
      </div>
   )
}

// #########
// # PARTS #
// #########

function GroupLabel({ text }: { text: string }) {
   return <div className="-mx-2 mb-1 flex h-7 shrink-0 items-center border-y border-border bg-panel-head px-3 text-[0.6rem] font-semibold uppercase tracking-wider text-muted first:-mt-2 first:border-t-0">{text}</div>
}

interface StructureRowButtonProps {
   row:            StructureRow
   /** The page template a template row belongs to, null for a flow row. */
   masterId:       NodeId | null
   /** The active sample does not print it: dimmed and tagged. */
   isHidden:       boolean
   /** The text of the tag after its label, null for none. */
   tagText:        string | null
   isDataTag:      boolean
   isWarningTag:   boolean
   /** The rules on the node and inside it, shown as its indicator chip. */
   rules:          readonly RuleEntry[]
   isSelected:     boolean
   /** A Repeat or repeated grid row with blocks under it: it carries the fold arrow. */
   isFoldable:     boolean
   isFolded:       boolean
   onToggleFold:   (nodeId: NodeId) => void
   onSelect:       (nodeId: NodeId, masterId: NodeId | null) => void
   onOpen:         (row: StructureRow, anchor: HTMLElement) => void
   onContextMenu:  (event: ReactMouseEvent<HTMLElement>, nodeId: NodeId, masterId: NodeId | null) => void
}

function StructureRowButton({
   row, masterId, isHidden, tagText, isDataTag, isWarningTag, rules, isSelected, isFoldable, isFolded, onToggleFold, onSelect, onOpen, onContextMenu,
}: StructureRowButtonProps) {
   const { t } = useLang()
   const unnamed = row.tableSize === null ? blockKindLabel(row.kind, t) : tableSizeLabel(row.tableSize, t)
   const repeatName = row.kind === 'repeat' && row.repeatArray !== null ? t.typstRepeatBracket.replace('{array}', () => row.repeatArray ?? '') : null
   const label = repeatName ?? (row.preview !== '' ? row.preview : row.name !== '' ? row.name : unnamed)
   const foldLabel = isFolded ? t.typstStructureUnfoldRepeated : t.typstStructureFoldRepeated
   return (
      // The arrow sits over the row's right end rather than inside the row button: a button never holds a button.
      <div className="relative shrink-0">
         <button
            type="button"
            data-structure-row={row.nodeId}
            onClick={() => onSelect(row.nodeId, masterId)}
            onDoubleClick={event => onOpen(row, event.currentTarget)}
            onContextMenu={event => onContextMenu(event, row.nodeId, masterId)}
            title={blockKindLabel(row.kind, t)}
            className={`flex h-7 w-full items-center gap-1.5 rounded-md text-left text-xs transition-colors cursor-pointer ${isFoldable ? 'pr-6' : 'pr-1'} ${
               isSelected ? '' : 'text-muted hover:text-text'
            } ${selectedRowClassName(isSelected, { bar: true })}`}
            style={{ paddingLeft: 4 + row.depth * INDENT_PX }}
         >
            <TypstBlockIcon kind={row.kind} size={13} className={`shrink-0 ${selectedIconClassName(isSelected, 'text-faint')} ${isHidden ? 'opacity-50' : ''}`} />
            <span className={`min-w-0 flex-1 truncate ${row.isEmpty ? 'italic opacity-60' : ''} ${isHidden ? 'opacity-50' : ''}`}>{label}</span>
            {rules.length > 0 && <RuleIndicator entries={rules} />}
            {isHidden ? (
               <span className="mr-1 shrink-0 rounded bg-data/14 px-1.5 py-px font-mono text-[0.6rem] font-semibold text-data">{t.typstShowHiddenTag}</span>
            ) : tagText !== null && (
               <span
                  data-structure-tag={isWarningTag ? 'warning' : ''}
                  className={`mr-1 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-px font-mono text-[0.6rem] font-semibold ${isDataTag ? 'bg-data/14 text-data' : isWarningTag ? 'bg-control text-yellow' : 'bg-control text-muted'}`}
               >
                  {isWarningTag && <TriangleAlert size={11} className="shrink-0" />}
                  {tagText}
               </span>
            )}
         </button>
         {isFoldable && (
            <button
               type="button"
               data-structure-fold={row.nodeId}
               title={foldLabel}
               aria-label={foldLabel}
               aria-expanded={!isFolded}
               onClick={() => onToggleFold(row.nodeId)}
               className="absolute right-0.5 top-1/2 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-faint transition-colors hover:bg-hover hover:text-text"
            >
               {isFolded ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button>
         )}
      </div>
   )
}
