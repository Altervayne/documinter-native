/*
 * The right-click on the Typst page, and the one menu it keeps open at a time. The menu belongs to what a left click
 * there would select (a placed item first, then what it holds on the next press), and the right-click selects it,
 * so the Block panel and the toolbar follow; empty page space opens the page's menu and clears the selection as a
 * click there does, the canvas around the pages Page view and the Document menu. A guide's strip opens the guide's
 * menu through here too, so a guide menu and a node menu are never open together. The rulers and the Custom lines
 * chrome keep their own menus: they take the press before it reaches the canvas column. Inside the node, the table
 * row and cell and the printed field under the pointer are read from the last good compile's boxes and outlined on
 * the page while the menu is open. Shift+F10 and the Menu key open the same menus from the keyboard, first row
 * focused: the selection's under its first box on the page, the selected guide's beside its strip, else the menu of
 * the page in view. A node's menu opened at a point carries what lies under the pointer, for its Select submenu.
 */

// -- React Imports --
import { useState } from 'react'
import type { MouseEvent as ReactMouseEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { isOfferedAt } from '../lib/typst/blockKinds'
import { densityOf } from '../lib/typst/model/density'
import { pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'
import { guideStripOf, isInView, nodeElementOf, pageInView, pointBelow, pointInside } from '../lib/typst/keyboardMenuAnchor'
import { canvasMenuTargetAt, subTargetsAt } from '../lib/typst/menuHitTest'
import { regionNodeId } from '../lib/typst/model/nodeIndex'
import { FLOW_INSERT_KINDS, TEMPLATE_INSERT_KINDS } from '../lib/typst/nodeMenuEntries'
import { canvasModeOf, clickSelection } from '../lib/typst/templateMode'
import { copyOfAttribute } from '../lib/typst/copyRegions'
import { scrollToCenterWithin } from '../lib/treeNavigation'
import { catalogDropAt } from '../organisms/TypstBlocksPanel/useCatalogCardDrag'

// -- Type Imports --
import type { TypstGuideRef } from '../contexts/TypstEditingContext'
import type { CatalogBlockKind } from '../lib/typst/blockKinds'
import type { CatalogDropTarget } from '../lib/typst/catalogDropTarget'
import type { ClientCandidates } from '../lib/typst/candidatesAtClient'
import type { CopyTrail } from '../lib/typst/copyRegions'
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
   /** What lies under a pointer event on a page, for the menu's Select; without it Select lists what holds the node. */
   candidatesOf?: (target: EventTarget | null, clientX: number, clientY: number) => ClientCandidates | null
}

export interface TypstCanvasMenu {
   menu:              CanvasMenu | null
   close:             () => void
   /** Selects what a left click on a node of the page (in a repeat's `copy`) selects, and returns it (null when
    *  nothing is). */
   selectFromPage:    (nodeId: NodeId, page?: number, copy?: CopyTrail | null) => NodeId | null
   /** The canvas column's right-click. */
   handleContextMenu: (event: ReactMouseEvent<HTMLElement>) => void
   /** A right-click a page sends on as if it had landed on `target` (a shape's missed area: what lies under it). */
   handleContextMenuOn: (target: Element, event: ReactMouseEvent<HTMLElement>) => void
   /** A guide strip's right-click: the guide is selected and its menu opens. */
   openGuideMenu:     (guide: TypstGuideRef, event: ReactMouseEvent<HTMLElement>) => void
   /** Shift+F10 or the Menu key: the menu of the selection, of the selected guide, or of the page in view, its
    *  first row focused. The selection is left as it is. */
   openFromKeys:      () => void
   /** The open node menu's sub-targets on a page, outlined while it is open. */
   subTargetMarksOn:  (page: number) => SubTargetMark[]
}

// ########
// # HOOK #
// ########

export function useTypstCanvasMenu({ scrollRef, isEnabled, isBusy, onEmptyClick, drawn, itemCount, candidatesOf }: CanvasMenuOptions): TypstCanvasMenu {
   const editing = useTypstEditing()
   const [menu, setMenu] = useState<CanvasMenu | null>(null)
   const open = (opened: OpenedMenu): void => setMenu(current => ({ ...opened, serial: (current?.serial ?? 0) + 1 }))

   function selectFromPage(nodeId: NodeId, page?: number, copy?: CopyTrail | null): NodeId | null {
      scrollRef.current?.focus({ preventScroll: true })
      const target = clickSelection(editing.document, nodeId, canvasModeOf(editing.templateMode), editing.selectedId)
      if (target !== null) editing.select(target, page, copy)
      return target
   }

   /** Where a card of every kind Insert here offers would land at the point, read while the page is as the writer
    *  sees it. */
   function dropsAt(x: number, y: number): Map<CatalogBlockKind, CatalogDropTarget | null> {
      const kinds = editing.templateMode === null ? FLOW_INSERT_KINDS : TEMPLATE_INSERT_KINDS
      return new Map(kinds.filter(kind => isOfferedAt(kind, densityOf(editing.document))).map(kind => [kind, catalogDropAt(editing.document, editing.templateMode, kind, x, y, false)]))
   }

   /** What the pointer is on inside the selected node, at a screen point over its page, in the copy of a repeat the
    *  right-click landed in. */
   function subTargetsOf(nodeId: NodeId, at: MenuPage, point: { x: number; y: number }, copy: CopyTrail | null): SubTargetHit {
      const canvas = scrollRef.current
      const frame = canvas === null ? null : pageFrameOf(canvas, at.page)
      if (frame === null) return { sub: {}, marks: [] }
      return subTargetsAt(editing.document, drawn, nodeId, at.page, pagePointOf(frame, point.x, point.y), itemCount, copy)
   }

   function openPageMenu(at: MenuPage | null, point: { x: number; y: number }, keyboard = false): void {
      onEmptyClick()
      open({
         kind:    'page',
         request: at === null
            ? { place: { kind: 'outside' }, point, drops: new Map(), keyboard }
            : { place: { kind: 'page', page: at.page, masterId: at.masterId }, point, drops: dropsAt(point.x, point.y), keyboard },
      })
   }

   /** Opens the menu for a right-click as if it had landed on `targetElement`. */
   function openMenuFor(targetElement: EventTarget | null, event: ReactMouseEvent<HTMLElement>): void {
      if (event.defaultPrevented) return
      event.preventDefault()
      if (!isEnabled || isBusy) return
      const point = { x: event.clientX, y: event.clientY }
      const target = canvasMenuTargetAt(targetElement)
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
            const copy = copyOfAttribute(target.element.getAttribute('data-region-copy'))
            // Read before the right-click selects: a click's pick depends on what is selected.
            const found = target.direct ? null : candidatesOf?.(targetElement, point.x, point.y) ?? null
            if (target.direct) {
               scrollRef.current?.focus({ preventScroll: true })
               editing.select(target.id, target.at.page)
               selected = target.id
            } else {
               selected = selectFromPage(regionNodeId(editing.document, target.id), target.at.page, copy)
            }
            // A node a click there does not select (the flow under the veil of an open page template) is page space.
            if (selected === null) {
               openPageMenu(target.at, point)
               return
            }
            // A hidden node prints nothing, so its hairline has nothing inside it to point at.
            const hit: SubTargetHit = target.direct ? { sub: {}, marks: [] } : subTargetsOf(selected, target.at, point, selected === target.id ? copy : null)
            open({
               kind:    'node',
               request: {
                  nodeId:     selected,
                  surface:    'canvas',
                  sub:        hit.sub,
                  point,
                  anchorRect: target.element.getBoundingClientRect(),
                  ...(found === null ? {} : { candidates: { page: found.page, rows: found.candidates } }),
               },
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

   function openFromKeys(): void {
      const canvas = scrollRef.current
      if (canvas === null || !isEnabled || isBusy) return
      const view = canvas.getBoundingClientRect()
      const guide = editing.selectedGuide
      if (guide !== null) {
         const strip = guideStripOf(canvas, guide.masterId, guide.guideId)
         if (strip === null) return
         const point = pointInside(strip.getBoundingClientRect(), view)
         open({ kind: 'guide', request: { guide, x: point.x, y: point.y, keyboard: true } })
         return
      }
      const nodeId = editing.selectedId
      if (nodeId !== null) {
         const openNodeMenu = (): void => {
            const box = nodeElementOf(canvas, nodeId, editing.selectedCopy)?.getBoundingClientRect() ?? null
            open({
               kind:    'node',
               request: {
                  nodeId,
                  surface:    'canvas',
                  sub:        {},
                  point:      box === null ? pointInside(view, view) : pointBelow(box, view),
                  anchorRect: box ?? view,
                  keyboard:   true,
               },
               marks:   [],
            })
         }
         // A node scrolled out of the view is brought back first, so its menu opens beside it. A menu closes on any
         // scroll outside it, so it opens once that scroll has landed (at once when the column could not move).
         const element = nodeElementOf(canvas, nodeId, editing.selectedCopy)
         if (element !== null && !isInView(element.getBoundingClientRect(), view)) {
            const before = { top: canvas.scrollTop, left: canvas.scrollLeft }
            canvas.addEventListener('scroll', openNodeMenu, { once: true })
            scrollToCenterWithin(canvas, element, { horizontal: true, behavior: 'instant' })
            if (canvas.scrollTop !== before.top || canvas.scrollLeft !== before.left) return
            canvas.removeEventListener('scroll', openNodeMenu)
         }
         openNodeMenu()
         return
      }
      const page = pageInView(canvas)
      openPageMenu(page?.at ?? null, pointInside(page?.element.getBoundingClientRect() ?? view, view), true)
   }

   return {
      menu,
      close:               () => setMenu(null),
      selectFromPage,
      handleContextMenu:   event => openMenuFor(event.target, event),
      handleContextMenuOn: openMenuFor,
      openGuideMenu,
      openFromKeys,
      subTargetMarksOn:    page => (menu?.kind === 'node' ? menu.marks.filter(mark => mark.page === page) : []),
   }
}
