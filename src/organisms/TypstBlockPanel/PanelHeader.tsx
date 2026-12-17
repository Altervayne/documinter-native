/*
 * The Block panel's header: the node's kind, then its name, renamed in place for a placed item and a slot (one name
 * for a placed item and the slot it holds alone), its rule chip on a document filled from data, and for a table or
 * a grid its size under the name. A Repeat or a repeated grid row is named by its array ("For each: exhibitors"),
 * with how many copies print in the sample under it. Quick actions: Edit in window, Show in Structure, and More,
 * whose menu (also on a right-click, and on Shift+F10 or the Menu key anywhere in the panel but a text field) is the
 * node's own menu with the panel's Collapse all and Expand all after it.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'

// -- Icon Imports --
import { ListTree, MoreHorizontal, SquarePen } from 'lucide-react'

// -- Type Imports --
import type { FlowNode, NodeId, TypstDocument } from '../../lib/typst/model/types'
import type { T } from '../../lib/i18n'
import type { NodeMenuRequest } from '../TypstNodeMenu'

// -- Lib / Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useKeyboardMenuGuard } from '../../hooks/useKeyboardMenuGuard'
import { useTypstNodeCommands } from '../../hooks/useTypstNodeCommands'
import { isMenuKey } from '../../lib/keyboardMenuGuard'
import { isOverlayOpen } from '../../lib/overlayOpen'
import { isSurfaceKeyTarget } from '../../lib/typst/surfaceKeys'
import { kindOfNode, nodeDisplayName, nodeKindLabel } from '../../lib/typst/blockKinds'
import { isVectorImage } from '../../lib/typst/imageFrameWords'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { loneTextBlockOf, nameTargetOf, renameNameTarget } from '../../lib/typst/model/placedName'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { ownRepeatSource } from '../../lib/typst/model/pressScope'
import { itemCountLabel, tableSizeLabel, tableSizeOf } from '../../lib/typst/press/dataLabels'
import { repeatCountsOf } from '../../lib/typst/press/repeatChrome'
import { treeFactsOf } from '../../lib/typst/press/treeFacts'
import { nodeRuleEntries } from '../../lib/typst/rules/ruleTargets'

// -- Component Imports --
import { HeaderActionButton } from '../../atoms/HeaderActionButton'
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'
import { VectorBadge } from '../../atoms/VectorBadge'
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

/** The line under the name: a table's columns and rows, a grid's cells (and its items when its row repeats), how
 *  many copies of a Repeat print and how they sit. */
function summaryOf(document: TypstDocument, node: FlowNode, t: T): string | null {
   const counts = repeatCountsOf(document, node.id)
   if (node.kind === 'grid') {
      const cells = node.cells.length === 1 ? t.typstGridCellCountOne : t.typstGridCellCount.replace('{count}', String(node.cells.length))
      return node.repeat === undefined || counts === null ? cells : `${cells}, ${itemCountLabel(counts.total, t)}`
   }
   if (node.kind === 'block' && node.type === 'table') {
      const tree = treeFactsOf(document, node.id)
      if (tree === null) return tableSizeLabel(tableSizeOf(node), t)
      return t.typstTreeSummaryTable.replace('{columns}', () => String(tableSizeOf(node).columns)).replace('{printed}', () => String(tree.printed))
   }
   if (node.kind !== 'repeat') return null
   if (counts === null || counts.printed === 0) return t.typstCopiesSummaryNone
   const perLine = node.columns ?? 1
   const summary = perLine === 1 ? t.typstCopiesSummaryStack : t.typstCopiesSummary.replace('{perLine}', String(perLine))
   return summary.replace('{count}', String(counts.printed))
}

/** "For each: " and the array's chip, the name of a repeat that has its array. */
function RepeatName({ array, t }: { array: string; t: T }) {
   const [before, after = ''] = t.typstRepeatBracket.split('{array}')
   return (
      <span data-panel-name="" className="flex min-w-0 items-center gap-1 text-sm leading-6 font-semibold text-text">
         <span className="shrink-0">{before.trim()}</span>
         <span className="min-w-0 truncate rounded bg-data/14 px-1.5 font-mono text-[11.5px] leading-5 font-medium text-data">{array}</span>
         {after.trim() !== '' && <span className="shrink-0">{after.trim()}</span>}
      </span>
   )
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
   const summary = summaryOf(editing.document, node, t)
   const repeatArray = ownRepeatSource(node)?.array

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
                  {repeatArray !== undefined ? <RepeatName array={repeatArray} t={t} />
                     : nameTarget === null || isFilled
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
                  {isVectorImage(editing.document, node) && <span className="ml-auto"><VectorBadge /></span>}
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
