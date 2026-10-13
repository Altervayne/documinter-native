/*
 * The Block panel's header: the node's kind, then its name, renamed in place for a placed item and a slot (one name
 * for a placed item and the slot it holds alone), its rule chip on a document filled from data, and for a table or
 * a grid its size under the name. Quick actions: Edit in window, Show in Structure, and More, whose menu (also on a
 * right-click, and on Shift+F10 or the Menu key anywhere in the panel but a text field) is the node's own menu with
 * the panel's Collapse all and Expand all after it.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'

// -- Icon Imports --
import { ListTree, MoreHorizontal, SquarePen } from 'lucide-react'

// -- Type Imports --
import type { FlowNode, NodeId } from '../../lib/typst/model/types'
import type { T } from '../../lib/i18n'
import type { NodeMenuRequest } from '../TypstNodeMenu'

// -- Lib / Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useKeyboardMenuGuard } from '../../hooks/useKeyboardMenuGuard'
import { useTypstNodeCommands } from '../../hooks/useTypstNodeCommands'
import { isMenuKey } from '../../lib/keyboardMenuGuard'
import { isOverlayOpen, isSurfaceKeyTarget } from '../../lib/typst/surfaceKeys'
import { kindOfNode, nodeDisplayName, nodeKindLabel } from '../../lib/typst/blockKinds'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { loneTextBlockOf, nameTargetOf, renameNameTarget } from '../../lib/typst/model/placedName'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { tableSizeLabel, tableSizeOf } from '../../lib/typst/press/dataLabels'
import { nodeRuleEntries } from '../../lib/typst/rules/ruleTargets'

// -- Component Imports --
import { HeaderActionButton } from '../../atoms/HeaderActionButton'
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'
import { RuleIndicator } from '../../molecules/RuleIndicator'
import { TypstEditableName } from '../../molecules/TypstEditableName'
import { TypstNodeMenu } from '../TypstNodeMenu'

// #############
// # CONSTANTS #
// #############

const NAME_LENGTH = 60

// ###########
// # HELPERS #
// ###########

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
   node:          FlowNode
   /** Filled page template content: no rename and no window. */
   isFilled:      boolean
   hasRules:      boolean
   /** The node Edit in window opens, null when it has none. */
   windowTarget:  NodeId | null
   onCollapseAll: () => void
   onExpandAll:   () => void
}

export function PanelHeader({ node, isFilled, hasRules, windowTarget, onCollapseAll, onExpandAll }: PanelHeaderProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const commands = useTypstNodeCommands()
   const [menu, setMenu] = useState<(NodeMenuRequest & { fromMore: boolean }) | null>(null)
   const location = findNode(editing.document, node.id)
   const isPageItem = node.kind === 'placed' && location?.parent.kind === 'masterRegion'
   const iconKind = kindOfNode(node)
   const kindLabel = nodeKindLabel(node, isPageItem, t)
   const nameTarget = nameTargetOf(node)
   const derivedName = nodeDisplayName(loneTextBlockOf(node) ?? node, t, NAME_LENGTH)
   const name = nameTarget !== null && nameTarget.label.trim() !== '' ? nameTarget.label.slice(0, NAME_LENGTH) : derivedName
   const summary = summaryOf(node, t)

   const rename = (next: string): void => {
      if (nameTarget === null) return
      const property = nameTarget.kind === 'slot' ? 'slotLabel' : 'label'
      editing.commit(typstPropertyUndoKind(nameTarget.nodeId, property), document => renameNameTarget(document, nameTarget, next))
   }
   const openWindow = (event: ReactMouseEvent<HTMLButtonElement>): void => {
      commands.openEditor(node.id, event.currentTarget.getBoundingClientRect())
   }
   const openMenu = (point: { x: number; y: number }, anchor: HTMLElement, fromMore: boolean, keyboard = false): void => {
      setMenu({ nodeId: node.id, surface: 'panel', sub: {}, point, anchorRect: anchor.getBoundingClientRect(), fromMore, keyboard })
   }
   const openFromMore = (more: HTMLElement, keyboard: boolean): void => {
      const rect = more.getBoundingClientRect()
      openMenu({ x: rect.left, y: rect.bottom + 4 }, more, true, keyboard)
   }

   // Shift+F10 and the Menu key open More's menu, its first row focused, from anywhere in the panel (the header's
   // parent) but a text field, which keeps the webview's own menu.
   const headerRef = useRef<HTMLDivElement>(null)
   const moreRef = useRef<HTMLButtonElement>(null)
   const armMenuKey = useKeyboardMenuGuard()
   const handleMenuKey = useEffectEvent((event: KeyboardEvent) => {
      const panel = headerRef.current?.parentElement ?? null
      if (panel === null || !isMenuKey(event) || !isSurfaceKeyTarget(event.target, panel)) return
      event.preventDefault()
      armMenuKey()
      const more = moreRef.current
      if (more !== null && !event.repeat && !isOverlayOpen(panel.ownerDocument)) openFromMore(more, true)
   })
   useEffect(() => {
      function onKeyDown(event: KeyboardEvent): void { handleMenuKey(event) }
      window.addEventListener('keydown', onKeyDown)
      return () => window.removeEventListener('keydown', onKeyDown)
   }, [])

   return (
      <>
         <div
            ref={headerRef}
            data-panel-header=""
            onContextMenu={event => {
               event.preventDefault()
               openMenu({ x: event.clientX, y: event.clientY }, event.currentTarget, false)
            }}
            className="group flex shrink-0 items-start gap-1.5 border-b border-border bg-panel-head py-2 pr-2 pl-3"
         >
            <div className="min-w-0 flex-1">
               <div className="flex items-center gap-1.5 text-[10.5px] leading-[13px] font-semibold tracking-wider text-muted uppercase">
                  <TypstBlockIcon kind={iconKind} size={12} className="shrink-0 text-muted" />
                  <span data-panel-kind="" className="truncate">{kindLabel}</span>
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
                           focusRequest={editing.nameFocus === nameTarget.nodeId}
                           onFocusTaken={() => editing.focusName(null)}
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
               <HeaderActionButton label={t.typstPanelShowInStructure} icon={<ListTree size={14} />} onClick={() => commands.showInStructure(node.id)} />
               <HeaderActionButton
                  ref={moreRef}
                  label={t.moreActions}
                  icon={<MoreHorizontal size={15} />}
                  open={menu?.fromMore === true}
                  onClick={event => openFromMore(event.currentTarget, false)}
               />
            </div>
         </div>
         {menu !== null && (
            <TypstNodeMenu request={menu} onClose={() => setMenu(null)} panel={{ collapseAll: onCollapseAll, expandAll: onExpandAll }} />
         )}
      </>
   )
}
