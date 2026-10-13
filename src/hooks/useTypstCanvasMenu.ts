/*
 * The right-click on the Typst page, and the one menu it keeps open at a time. The menu belongs to what a left click
 * there would select (a placed item first, then what it holds on the next press), and the right-click selects it,
 * so the Block panel and the toolbar follow; empty page space opens the page's menu and clears the selection as a
 * click there does, the canvas around the pages Page view and the Document menu. A guide's strip opens the guide's
 * menu through here too, so a guide menu and a node menu are never open together. The rulers and the Custom lines
 * chrome keep their own menus: they take the press before it reaches the canvas column. Inside the node, the table
 * row and cell and the printed field under the pointer are read from the last good compile's boxes and outlined on
 * the page while the menu is open.
 */

// -- React Imports --
import { useState } from 'react'
import type { MouseEvent as ReactMouseEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { CATALOG_DENSITY, isOfferedAt } from '../lib/typst/blockKinds'
import { pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'
import { canvasMenuTargetAt, subTargetsAt } from '../lib/typst/menuHitTest'
import { regionNodeId } from '../lib/typst/model/nodeIndex'
import { FLOW_INSERT_KINDS, TEMPLATE_INSERT_KINDS } from '../lib/typst/nodeMenuEntries'
import { canvasModeOf, clickSelection } from '../lib/typst/templateMode'
import { catalogDropAt } from '../organisms/TypstBlocksPanel/useCatalogCardDrag'

// -- Type Imports --
import type { TypstGuideRef } from '../contexts/TypstEditingContext'
import type { CatalogBlockKind } from '../lib/typst/blockKinds'
import type { CatalogDropTarget } from '../lib/typst/catalogDropTarget'
import type { DrawnBoxes, MenuPage, SubTargetHit, SubTargetMark } from '../lib/typst/menuHitTest'
import type { DataPath, NodeId } from '../lib/typst/model/types'
import type { GuideMenuRequest } from '../organisms/TypstGuideMenu'
import type { NodeMenuRequest } from '../organisms/TypstNodeMenu'
import type { PageMenuRequest } from '../organisms/TypstPageMenu'

// #########
// # TYPES #
// #########

type OpenedMenu =
   /** `marks` outline its sub-targets on their page while it is open. */
   | { kind: 'node'; request: NodeMenuRequest; marks: SubTargetMark[] }
   | { kind: 'page'; request: PageMenuRequest }
   | { kind: 'guide'; request: GuideMenuRequest }

/** The one menu open over the page; `serial` tells a menu opened by the next right-click from the one before. */
export type CanvasMenu = OpenedMenu & { serial: number }

interface CanvasMenuOptions {
   /** The scrolling canvas column, which takes the keys once a node is selected on it. */
   scrollRef:    RefObject<HTMLDivElement | null>
   /** False while there is no page to act on (off the desktop): a right-click opens nothing. */
   isEnabled:    boolean
   /** A gesture holds the page (a drag, a carried block): a right-click opens nothing. */
   isBusy:       boolean
   /** What a left click on empty canvas does: clears the selection, or the lines mode's range. */
   onEmptyClick: () => void
   /** The last good compile, where a row, a cell or a field under the pointer is read. */
   drawn:        DrawnBoxes
   /** How many items an array holds in the active sample. */
   itemCount:    (array: DataPath) => number
}

export interface TypstCanvasMenu {
   menu:              CanvasMenu | null
   close:             () => void
   /** Selects what a left click on a node of the page selects, and returns it (null when nothing is). */
   selectFromPage:    (nodeId: NodeId, page?: number) => NodeId | null
   /** The canvas column's right-click. */
   handleContextMenu: (event: ReactMouseEvent<HTMLElement>) => void
   /** A guide strip's right-click: the guide is selected and its menu opens. */
   openGuideMenu:     (guide: TypstGuideRef, event: ReactMouseEvent<HTMLElement>) => void
   /** The open node menu's sub-targets on a page, outlined while it is open. */
   subTargetMarksOn:  (page: number) => SubTargetMark[]
}

// ########
// # HOOK #
// ########

export function useTypstCanvasMenu({ scrollRef, isEnabled, isBusy, onEmptyClick, drawn, itemCount }: CanvasMenuOptions): TypstCanvasMenu {
   const editing = useTypstEditing()
   const [menu, setMenu] = useState<CanvasMenu | null>(null)
   const open = (opened: OpenedMenu): void => setMenu(current => ({ ...opened, serial: (current?.serial ?? 0) + 1 }))

   function selectFromPage(nodeId: NodeId, page?: number): NodeId | null {
      scrollRef.current?.focus({ preventScroll: true })
      const target = clickSelection(editing.document, nodeId, canvasModeOf(editing.templateMode), editing.selectedId)
      if (target !== null) editing.select(target, page)
      return target
   }

   /** Where a card of every kind Insert here offers would land at the point, read while the page is as the writer
    *  sees it. */
   function dropsAt(x: number, y: number): Map<CatalogBlockKind, CatalogDropTarget | null> {
      const kinds = editing.templateMode === null ? FLOW_INSERT_KINDS : TEMPLATE_INSERT_KINDS
      return new Map(kinds.filter(kind => isOfferedAt(kind, CATALOG_DENSITY)).map(kind => [kind, catalogDropAt(editing.document, editing.templateMode, kind, x, y, false)]))
   }

   /** What the pointer is on inside the selected node, at a screen point over its page. */
   function subTargetsOf(nodeId: NodeId, at: MenuPage, point: { x: number; y: number }): SubTargetHit {
      const canvas = scrollRef.current
      const frame = canvas === null ? null : pageFrameOf(canvas, at.page)
      if (frame === null) return { sub: {}, marks: [] }
      return subTargetsAt(editing.document, drawn, nodeId, at.page, pagePointOf(frame, point.x, point.y), itemCount)
   }

   function openPageMenu(at: MenuPage | null, point: { x: number; y: number }): void {
      onEmptyClick()
      open({
         kind:    'page',
         request: at === null
            ? { place: { kind: 'outside' }, point, drops: new Map() }
            : { place: { kind: 'page', page: at.page, masterId: at.masterId }, point, drops: dropsAt(point.x, point.y) },
      })
   }

   function handleContextMenu(event: ReactMouseEvent<HTMLElement>): void {
      if (event.defaultPrevented) return
      event.preventDefault()
      if (!isEnabled || isBusy) return
      const point = { x: event.clientX, y: event.clientY }
      const target = canvasMenuTargetAt(event.target)
      switch (target.kind) {
         case 'chrome':
            return
         case 'outside':
            openPageMenu(null, point)
            return
         case 'page':
            openPageMenu(target.at, point)
            return
         case 'node': {
            let selected: NodeId | null
            if (target.direct) {
               scrollRef.current?.focus({ preventScroll: true })
               editing.select(target.id, target.at.page)
               selected = target.id
            } else {
               selected = selectFromPage(regionNodeId(editing.document, target.id), target.at.page)
            }
            // A node a click there does not select (the flow under the veil of an open page template) is page space.
            if (selected === null) {
               openPageMenu(target.at, point)
               return
            }
            // A hidden node prints nothing, so its hairline has nothing inside it to point at.
            const hit: SubTargetHit = target.direct ? { sub: {}, marks: [] } : subTargetsOf(selected, target.at, point)
            open({
               kind:    'node',
               request: { nodeId: selected, surface: 'canvas', sub: hit.sub, point, anchorRect: target.element.getBoundingClientRect() },
               marks:   hit.marks,
            })
         }
      }
   }

   function openGuideMenu(guide: TypstGuideRef, event: ReactMouseEvent<HTMLElement>): void {
      event.preventDefault()
      event.stopPropagation()
      editing.selectGuide(guide)
      open({ kind: 'guide', request: { guide, x: event.clientX, y: event.clientY } })
   }

   return {
      menu,
      close:            () => setMenu(null),
      selectFromPage,
      handleContextMenu,
      openGuideMenu,
      subTargetMarksOn: page => (menu?.kind === 'node' ? menu.marks.filter(mark => mark.page === page) : []),
   }
}
