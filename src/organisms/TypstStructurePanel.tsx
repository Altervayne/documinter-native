// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Icon Imports --
import { ChevronDown, ChevronRight, LayoutTemplate } from 'lucide-react'

// -- Type Imports --
import type { StructureRow, StructureTag } from '../lib/typst/structureTree'
import type { RuleEntry } from '../lib/typst/rules/ruleTargets'
import type { NodeId } from '../lib/typst/model/types'
import type { T } from '../lib/i18n'

// -- Lib / Context Imports --
import { blockKindLabel } from '../lib/typst/blockKinds'
import { buildStructureTree } from '../lib/typst/structureTree'
import { nodesHiddenInActiveSample } from '../lib/typst/press/hiddenNodes'
import { findNode } from '../lib/typst/model/nodeIndex'
import { nodeRuleEntries } from '../lib/typst/rules/ruleTargets'
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstDeleteKey } from '../hooks/useTypstDeleteKey'

// -- Component Imports --
import { TypstBlockIcon } from '../atoms/TypstBlockIcon'
import { RuleIndicator } from '../molecules/RuleIndicator'

// #############
// # CONSTANTS #
// #############

// A nested row steps in by this much per level, so a grid's content reads as inside its grid.
const INDENT_PX = 18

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
   }
}

// #############
// # COMPONENT #
// #############

/** The Structure panel of a Typst document: the page templates with their items, then the main flow in reading
 *  order, nested nodes stepped in under their grid, columns or placed parent. A click selects the node and
 *  brings it into view on the page (a node that prints nothing yet, an empty paragraph, is reachable here); a
 *  double-click on a flow row opens its editor window; Delete removes a selected flow row's node. Template rows
 *  select only: templates are not edited from here. */
export function TypstStructurePanel() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const tree = buildStructureTree(editing.document)
   const hidden = nodesHiddenInActiveSample(editing.document)
   const chips = useFieldChips()
   // Every node carrying a rule, on it or inside it, shows the indicator chip after its label.
   const rulesOf = (nodeId: NodeId): readonly RuleEntry[] => {
      if (chips?.hasFields !== true) return []
      const node = findNode(editing.document, nodeId)?.node
      return node === undefined ? [] : nodeRuleEntries(node)
   }
   const [collapsedTemplates, setCollapsedTemplates] = useState<ReadonlySet<NodeId>>(new Set())
   const scrollRef = useRef<HTMLDivElement>(null)

   // The panel holds focus once a row is clicked, so Delete reaches its key handler: a clicked row button does
   // not take focus on every platform, and it goes away with its node.
   function selectRow(nodeId: NodeId): void {
      scrollRef.current?.focus({ preventScroll: true })
      editing.reveal(nodeId)
   }
   const handleDeleteKey = useTypstDeleteKey(nodeId => {
      if (nodeId === null) editing.select(null)
      else editing.reveal(nodeId)
   })

   // A node selected on the page or in another panel brings its row into view here too.
   const { selectedId } = editing
   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null || selectedId === null) return
      const row = scroller.querySelector(`[data-structure-row="${CSS.escape(selectedId)}"]`)
      if (row !== null) scrollIntoViewWithin(scroller, row)
   }, [selectedId])

   function toggleTemplate(masterId: NodeId): void {
      setCollapsedTemplates(current => {
         const next = new Set(current)
         if (next.has(masterId)) next.delete(masterId)
         else next.add(masterId)
         return next
      })
   }

   function openEditor(row: StructureRow, anchor: HTMLElement): void {
      if (row.hasEditorWindow) editing.openEditor({ nodeId: row.nodeId, anchorRect: anchor.getBoundingClientRect() })
   }

   return (
      <div ref={scrollRef} tabIndex={-1} onKeyDown={handleDeleteKey} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2 outline-none">
         {tree.templates.length > 0 && <GroupLabel text={t.typstStructurePageTemplates} />}
         {tree.templates.map(template => {
            const isCollapsed = collapsedTemplates.has(template.masterId)
            return (
               <div key={template.masterId} className="flex flex-col">
                  <button
                     type="button"
                     onClick={() => toggleTemplate(template.masterId)}
                     title={t.typstStructureToggleTemplate}
                     aria-expanded={!isCollapsed}
                     className="mb-0.5 flex h-8 items-center gap-1 rounded-md pl-0.5 text-left text-xs font-medium text-text transition-colors hover:bg-accent/8 cursor-pointer"
                  >
                     {isCollapsed
                        ? <ChevronRight size={14} className="shrink-0 text-muted/50" />
                        : <ChevronDown size={14} className="shrink-0 text-muted/50" />}
                     <LayoutTemplate size={13} className="shrink-0 text-muted/50" />
                     <span className="min-w-0 flex-1 truncate">{template.name}</span>
                  </button>
                  {!isCollapsed && (
                     <div className="mb-1.5 ml-5 flex flex-col">
                        {template.rows.map(row => (
                           <StructureRowButton
                              key={row.nodeId}
                              row={row}
                              isHidden={hidden.has(row.nodeId)}
                              rules={rulesOf(row.nodeId)}
                              isSelected={editing.selectedId === row.nodeId}
                              onSelect={() => selectRow(row.nodeId)}
                           />
                        ))}
                     </div>
                  )}
               </div>
            )
         })}

         <GroupLabel text={t.typstStructureFlow} />
         {tree.flow.map(row => (
            <StructureRowButton
               key={row.nodeId}
               row={row}
               isHidden={hidden.has(row.nodeId)}
               rules={rulesOf(row.nodeId)}
               isSelected={editing.selectedId === row.nodeId}
               onSelect={() => selectRow(row.nodeId)}
               onOpen={anchor => openEditor(row, anchor)}
            />
         ))}
      </div>
   )
}

// #########
// # PARTS #
// #########

function GroupLabel({ text }: { text: string }) {
   return <div className="px-1 pb-1 pt-1.5 text-[0.6rem] font-semibold uppercase tracking-wider text-muted/60">{text}</div>
}

interface StructureRowButtonProps {
   row:        StructureRow
   /** The active sample does not print it: dimmed and tagged. */
   isHidden:   boolean
   /** The rules on the node and inside it, shown as its indicator chip. */
   rules:      readonly RuleEntry[]
   isSelected: boolean
   onSelect:   () => void
   onOpen?:    (anchor: HTMLElement) => void
}

function StructureRowButton({ row, isHidden, rules, isSelected, onSelect, onOpen }: StructureRowButtonProps) {
   const { t } = useLang()
   const label = row.preview === '' ? blockKindLabel(row.kind, t) : row.preview
   return (
      <button
         type="button"
         data-structure-row={row.nodeId}
         onClick={onSelect}
         onDoubleClick={event => onOpen?.(event.currentTarget)}
         title={blockKindLabel(row.kind, t)}
         className={`flex h-7 w-full shrink-0 items-center gap-1.5 rounded-md pr-1 text-left text-xs transition-colors cursor-pointer ${
            isSelected ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-accent/8 hover:text-text'
         }`}
         style={{ paddingLeft: 4 + row.depth * INDENT_PX }}
      >
         <TypstBlockIcon kind={row.kind} size={13} className={`shrink-0 ${isSelected ? 'text-accent' : 'text-muted/40'} ${isHidden ? 'opacity-50' : ''}`} />
         <span className={`min-w-0 flex-1 truncate ${row.isEmpty ? 'italic opacity-60' : ''} ${isHidden ? 'opacity-50' : ''}`}>{label}</span>
         <RuleIndicator entries={rules} />
         {isHidden ? (
            <span className="mr-1 shrink-0 rounded bg-data/14 px-1.5 py-px font-mono text-[0.6rem] font-semibold text-data">{t.typstShowHiddenTag}</span>
         ) : row.tag !== null && (
            <span className={`mr-1 shrink-0 rounded px-1.5 py-px font-mono text-[0.6rem] font-semibold ${row.tag === 'repeats' ? 'bg-data/14 text-data' : 'bg-accent/12 text-accent'}`}>
               {tagLabel(row.tag, t)}
            </span>
         )}
      </button>
   )
}
