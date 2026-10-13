/*
 * The Block panel's header: the node's kind, then its name, renamed in place for a placed item and a slot (one name
 * for a placed item and the slot it holds alone), its rule chip on a document filled from data, and for a table or
 * a grid its size under the name. Quick actions: Edit in window, Show in Structure, and More, whose menu (also on a
 * right-click) duplicates or deletes the node and collapses or expands every section.
 */

// -- React Imports --
import { useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'

// -- Icon Imports --
import { ChevronsDownUp, ChevronsUpDown, Copy, ListTree, MoreHorizontal, SquarePen, Trash2 } from 'lucide-react'

// -- Type Imports --
import type { FlowNode, NodeId } from '../../lib/typst/model/types'
import type { T } from '../../lib/i18n'

// -- Lib / Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'
import { blockKindLabel, kindOfNode, nodeDisplayName } from '../../lib/typst/blockKinds'
import { canDelete } from '../../lib/typst/editPermissions'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { loneTextBlockOf, nameTargetOf, renameNameTarget } from '../../lib/typst/model/placedName'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { selectionAfterRemoval } from '../../lib/typst/nodeDeleteKey'
import { tableSizeLabel, tableSizeOf } from '../../lib/typst/press/dataLabels'
import { nodeRuleEntries } from '../../lib/typst/rules/ruleTargets'
import { canvasModeOf, isTemplateNode } from '../../lib/typst/templateMode'

// -- Component Imports --
import { HeaderActionButton } from '../../atoms/HeaderActionButton'
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'
import { ContextMenu, type ContextMenuEntry } from '../../molecules/ContextMenu'
import { RuleIndicator } from '../../molecules/RuleIndicator'
import { TypstEditableName } from '../../molecules/TypstEditableName'

// #############
// # CONSTANTS #
// #############

const NAME_LENGTH = 60

// ###########
// # HELPERS #
// ###########

function kindLabelOf(node: FlowNode, isPageItem: boolean, t: T): string {
   if (node.kind === 'placed') return isPageItem ? t.typstPanelPageItem : t.typstCatalogPlaced
   return blockKindLabel(kindOfNode(node), t)
}

/** The size under the name: a table's columns and rows, a grid's cells. */
function summaryOf(node: FlowNode, t: T): string | null {
   if (node.kind === 'grid') return node.cells.length === 1 ? t.typstGridCellCountOne : t.typstGridCellCount.replace('{count}', String(node.cells.length))
   if (node.kind === 'block' && node.type === 'table') return tableSizeLabel(tableSizeOf(node), t)
   return null
}

// #############
// # COMPONENT #
// #############

interface PanelHeaderProps {
   node:              FlowNode
   /** Filled page template content: no rename, no window, no duplicate or delete. */
   isFilled:          boolean
   hasRules:          boolean
   /** The node Edit in window opens, null when it has none. */
   windowTarget:      NodeId | null
   onShowInStructure: () => void
   onCollapseAll:     () => void
   onExpandAll:       () => void
}

export function PanelHeader({ node, isFilled, hasRules, windowTarget, onShowInStructure, onCollapseAll, onExpandAll }: PanelHeaderProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(node.id)
   const [menu, setMenu] = useState<{ x: number; y: number; fromMore: boolean } | null>(null)
   const location = findNode(editing.document, node.id)
   const isPageItem = node.kind === 'placed' && location?.parent.kind === 'masterRegion'
   const iconKind = kindOfNode(node)
   const nameTarget = nameTargetOf(node)
   const derivedName = nodeDisplayName(loneTextBlockOf(node) ?? node, t, NAME_LENGTH)
   const name = nameTarget !== null && nameTarget.label.trim() !== '' ? nameTarget.label.slice(0, NAME_LENGTH) : derivedName
   const summary = summaryOf(node, t)
   const mode = canvasModeOf(editing.templateMode)
   const deletable = !isFilled && canDelete(editing.document, node.id, mode)

   const rename = (next: string): void => {
      if (nameTarget === null) return
      const property = nameTarget.kind === 'slot' ? 'slotLabel' : 'label'
      editing.commit(typstPropertyUndoKind(nameTarget.nodeId, property), document => renameNameTarget(document, nameTarget, next))
   }
   const openWindow = (event: ReactMouseEvent<HTMLButtonElement>): void => {
      if (windowTarget !== null) editing.openEditor({ nodeId: windowTarget, anchorRect: event.currentTarget.getBoundingClientRect() })
   }
   const remove = (): void => {
      if (operations === null) return
      if (!deletable) {
         if (mode === 'content' && isTemplateNode(editing.document, node.id)) editing.noteDeleteRefused(node.id)
         return
      }
      const next = selectionAfterRemoval(operations.siblings, operations.location.index)
      operations.remove()
      editing.select(next)
   }
   const entries: ContextMenuEntry[] = [
      { type: 'title', label: kindLabelOf(node, isPageItem, t), icon: <TypstBlockIcon kind={iconKind} size={13} /> },
      { label: t.duplicateBlock, icon: <Copy size={13} />, disabled: isFilled || operations === null, onSelect: () => operations?.duplicate() },
      { label: t.deleteBlock, icon: <Trash2 size={13} />, danger: true, disabled: !deletable, onSelect: remove },
      { type: 'separator' },
      { label: t.typstPanelCollapseAll, icon: <ChevronsDownUp size={13} />, onSelect: onCollapseAll },
      { label: t.typstPanelExpandAll, icon: <ChevronsUpDown size={13} />, onSelect: onExpandAll },
   ]

   return (
      <>
         <div
            data-panel-header=""
            onContextMenu={event => {
               event.preventDefault()
               setMenu({ x: event.clientX, y: event.clientY, fromMore: false })
            }}
            className="group flex shrink-0 items-start gap-1.5 border-b border-border bg-panel-head py-2 pr-2 pl-3"
         >
            <div className="min-w-0 flex-1">
               <div className="flex items-center gap-1.5 text-[10.5px] leading-[13px] font-semibold tracking-wider text-muted uppercase">
                  <TypstBlockIcon kind={iconKind} size={12} className="shrink-0 text-muted" />
                  <span data-panel-kind="" className="truncate">{kindLabelOf(node, isPageItem, t)}</span>
               </div>
               <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                  {nameTarget === null || isFilled
                     ? <span data-panel-name="" className="min-w-0 truncate text-sm leading-6 font-semibold text-text">{name}</span>
                     : (
                        <TypstEditableName
                           key={nameTarget.nodeId}
                           name={name}
                           value={nameTarget.label}
                           placeholder={derivedName}
                           onCommit={rename}
                           focusRequest={nameTarget.kind === 'slot' && editing.slotLabelFocus === nameTarget.nodeId}
                           onFocusTaken={() => editing.focusSlotLabel(null)}
                        />
                     )}
                  {hasRules && <RuleIndicator entries={nodeRuleEntries(editing.document, node)} />}
               </div>
               {summary !== null && <div data-panel-summary="" className="mt-0.5 text-[11.5px] text-muted">{summary}</div>}
            </div>
            <div className="mt-0.5 flex shrink-0 gap-px">
               <HeaderActionButton
                  label={t.typstPanelEditInWindow}
                  icon={<SquarePen size={14} />}
                  disabled={isFilled || windowTarget === null}
                  onClick={openWindow}
               />
               <HeaderActionButton label={t.typstPanelShowInStructure} icon={<ListTree size={14} />} onClick={onShowInStructure} />
               <HeaderActionButton
                  label={t.moreActions}
                  icon={<MoreHorizontal size={15} />}
                  open={menu?.fromMore === true}
                  onClick={event => {
                     const rect = event.currentTarget.getBoundingClientRect()
                     setMenu({ x: rect.left, y: rect.bottom + 4, fromMore: true })
                  }}
               />
            </div>
         </div>
         {menu !== null && <ContextMenu position={{ x: menu.x, y: menu.y }} entries={entries} onClose={() => setMenu(null)} />}
      </>
   )
}
