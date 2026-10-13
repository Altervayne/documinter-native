/*
 * Dragging ruler guides on the Typst page: a press on the top ruler drags out a horizontal guide and one on the left
 * ruler a vertical guide; a press on a guide's ruler mark or on the guide on the page moves it. Past a few pixels the
 * guide follows the pointer on every page of its template (see guideGesture for where it lands), the pointer keeps
 * the guide's resize cursor whatever it crosses, and the release commits once. A new guide keeps the current selection and flashes where it lands; a moved guide is selected. Over a
 * ruler or off the paper a moved guide is removed on release and a new one is dropped. A guide of a template whose
 * guides are locked does not move: the drag shows the refusal instead. Escape puts everything back, and an undo that
 * takes the moved guide away ends the drag. A press that never travels selects the guide pressed. Add a guide here,
 * in the page's menu, lands a new guide at a point as a ruler drag released there would.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context / Hook Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useLengthFormat } from './useLengthFormat'

// -- Type Imports --
import type { TypstGuideRef } from '../contexts/TypstEditingContext'
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { PageMaster, TypstDocument } from '../lib/typst/model/types'
import type { GuideAxis, GuideDrop, GuidePageBox, GuidePlace } from '../lib/typst/guideGesture'
import type { LengthUnit } from '../lib/lengthUnits'
import type { GuideDragPreview } from '../lib/typst/guideView'

// -- Utils Imports --
import { pagePointNear } from '../lib/typst/canvasPages'
import { addGuide, guideLyingAt, guidesOf, moveGuide, removeGuide } from '../lib/typst/model/guideOperations'
import { typstMasterUndoKind } from '../lib/typst/model/undoKinds'
import { contentAreaOfPage } from '../lib/typst/pageContentArea'
import { GUIDE_ACTIVATION_PX, guideDropAt, guidePlaceAt, guideSnapLines } from '../lib/typst/guideGesture'

// #############
// # CONSTANTS #
// #############

// How long a new guide stays highlighted where it landed.
const FLASH_MS = 900

// The body class that holds a guide's resize cursor over everything the pointer crosses while it is dragged
// (typstPageGuides.css).
const DRAG_CURSOR_CLASS: Record<GuideAxis, string> = {
   horizontal: 'guide-moving-rows',
   vertical:   'guide-moving-columns',
}

// #########
// # TYPES #
// #########

/** A guide drag as the page draws it, with the pointer and the template the guide belongs to. */
export interface GuideDragView extends GuideDragPreview {
   kind:         'create' | 'move'
   clientX:      number
   clientY:      number
   templateName: string
}

type GuideSource =
   | { kind: 'create'; axis: GuideAxis }
   | { kind: 'move'; axis: GuideAxis; masterId: string; guideId: string }

interface GuideDragOptions {
   scrollRef: RefObject<HTMLDivElement | null>
   /** The regions of the shown pages, which a dragged guide snaps to. */
   regions:   readonly ClickRegion[]
   /** The Snap toggle: off, a guide lands on the ruler's ticks only. */
   snapping:  boolean
   /** A drag on locked guides, refused at a point of a page. */
   onRefused: (page: number, point: { x: number; y: number }) => void
}

export interface TypstGuideDrag {
   drag:           GuideDragView | null
   /** The new guide highlighted where it landed, for a moment. */
   flash:          TypstGuideRef | null
   /** A press on a ruler: a new guide, or a move when it is on a guide's mark (`data-guide-mark`). */
   beginFromRuler: (side: 'top' | 'left', event: ReactPointerEvent<Element>) => void
   /** A press on a guide drawn on the page. */
   beginFromGuide: (guide: TypstGuideRef, axis: GuideAxis, event: ReactPointerEvent<Element>) => void
   /** True once for the click that ends a drag, which must not select what is under the pointer. */
   takeClick:      () => boolean
   /** A new guide of `axis` at a point of a page, snapped and on the ticks as a ruler drag lands. */
   addAt:          (axis: GuideAxis, clientX: number, clientY: number) => void
}

/** What a guide's landing reads besides the pointer: the regions it snaps to, the Snap toggle, the unit. */
interface LandingSettings {
   regions:  readonly ClickRegion[]
   snapping: boolean
   unit:     LengthUnit
}

// ###########
// # HELPERS #
// ###########

function masterById(document: TypstDocument, masterId: string): PageMaster | undefined {
   return document.masters.find(master => master.id === masterId)
}

/** The pages drawn in the scroll area, as a guide drag reads them. */
function pageBoxesOf(scroller: Element): GuidePageBox[] {
   return Array.from(scroller.querySelectorAll<HTMLElement>('[data-page-index]'), element => {
      const box = element.getBoundingClientRect()
      const widthPt = Number(element.dataset.pageWidthPt ?? 0)
      const heightPt = Number(element.dataset.pageHeightPt ?? 0)
      return {
         index:    Number(element.dataset.pageIndex),
         masterId: element.dataset.pageMaster ?? '',
         left:     box.left,
         top:      box.top,
         width:    box.width,
         height:   widthPt > 0 ? heightPt * box.width / widthPt : 0,
         widthPt,
         heightPt,
      }
   }).filter(page => page.widthPt > 0 && page.width > 0)
}

/** Where a guide of `axis` lands at `rawPt` of a page: on a line within reach, else on the ruler's tick. */
function landingOf(axis: GuideAxis, place: { page: GuidePageBox; rawPt: number }, master: PageMaster, exceptId: string | null, settings: LandingSettings, free: boolean): GuideDrop {
   const { page } = place
   const size = { widthPt: page.widthPt, heightPt: page.heightPt }
   const lines = guideSnapLines({
      axis,
      page:        size,
      contentArea: contentAreaOfPage(master, page.index, size),
      regions:     settings.regions.filter(region => region.page === page.index),
      guides:      guidesOf(master),
      exceptId,
   })
   return guideDropAt({ axis, rawPt: place.rawPt, page: size, lines, pxPerPt: page.width / page.widthPt, unit: settings.unit, free, snapping: settings.snapping })
}

function setTextSelectable(isSelectable: boolean): void {
   window.document.body.style.userSelect = isSelectable ? '' : 'none'
}

function setDragCursor(axis: GuideAxis | null): void {
   window.document.body.classList.remove(DRAG_CURSOR_CLASS.horizontal, DRAG_CURSOR_CLASS.vertical)
   if (axis !== null) window.document.body.classList.add(DRAG_CURSOR_CLASS[axis])
}

// ########
// # HOOK #
// ########

export function useTypstGuideDrag({ scrollRef, regions, snapping, onRefused }: GuideDragOptions): TypstGuideDrag {
   const editing = useTypstEditing()
   const format = useLengthFormat()
   const [drag, setDrag] = useState<GuideDragView | null>(null)
   const [flash, setFlash] = useState<TypstGuideRef | null>(null)
   const documentRef = useRef(editing.document)
   const clickTaken = useRef(false)
   const flashTimer = useRef(0)

   useEffect(() => { documentRef.current = editing.document })
   useEffect(() => () => window.clearTimeout(flashTimer.current), [])

   function selectGuide(guide: TypstGuideRef): void {
      editing.selectGuide(guide)
      // The page takes the keys, so Delete and the arrows reach the guide.
      scrollRef.current?.focus({ preventScroll: true })
   }

   function flashGuide(guide: TypstGuideRef): void {
      setFlash(guide)
      window.clearTimeout(flashTimer.current)
      flashTimer.current = window.setTimeout(() => setFlash(null), FLASH_MS)
   }

   function begin(source: GuideSource, event: ReactPointerEvent<Element>): void {
      const scrolling = scrollRef.current
      if (event.button !== 0 || scrolling === null) return
      const scroller: HTMLDivElement = scrolling
      event.preventDefault()
      event.stopPropagation()
      const startX = event.clientX
      const startY = event.clientY
      const snapshot = { regions, snapping, unit: format.unit, wasShown: editing.showGuides }
      let isActive = false
      let last: GuideDragView | null = null

      function stop(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         window.removeEventListener('pointercancel', cancel)
         window.removeEventListener('keydown', handleEscape, true)
         setTextSelectable(true)
         setDragCursor(null)
         // The click the release fires lands on whatever is under the pointer then; it belongs to the drag.
         window.setTimeout(() => { clickTaken.current = false }, 0)
      }
      function cancel(): void {
         stop()
         setDrag(null)
      }

      /** Whether the drag moves guides that are locked: the moved guide's template, or for a new guide the
       *  template of the page nearest the pointer. */
      function isRefused(near: { page: number } | null): boolean {
         const document = documentRef.current
         if (source.kind === 'move') return masterById(document, source.masterId)?.guidesLocked === true
         const masterId = near === null ? null : scroller.querySelector(`[data-page-index="${near.page}"]`)?.getAttribute('data-page-master') ?? null
         return masterId !== null && masterById(document, masterId)?.guidesLocked === true
      }

      function placeOf(clientX: number, clientY: number): GuidePlace {
         const box = scroller.getBoundingClientRect()
         const overRuler = clientX < box.left || clientY < box.top
         const pages = pageBoxesOf(scroller)
         return guidePlaceAt(source.axis, pages, clientX, clientY, overRuler, source.kind === 'move' ? source.masterId : null)
      }

      function handleMove(moveEvent: PointerEvent): void {
         if (!isActive) {
            if (Math.abs(moveEvent.clientX - startX) + Math.abs(moveEvent.clientY - startY) < GUIDE_ACTIVATION_PX) return
            isActive = true
            const near = pagePointNear(scroller, moveEvent.clientX, moveEvent.clientY)
            if (isRefused(near)) {
               stop()
               if (near !== null) onRefused(near.page, near.point)
               return
            }
            clickTaken.current = true
            setTextSelectable(false)
            setDragCursor(source.axis)
            // Dragging a guide out while guides are hidden shows them again.
            if (source.kind === 'create' && !snapshot.wasShown) editing.setShowGuides(true)
         }
         const document = documentRef.current
         if (source.kind === 'move' && !guidesOf(masterById(document, source.masterId) ?? {}).some(guide => guide.id === source.guideId)) {
            cancel()
            return
         }
         const place = placeOf(moveEvent.clientX, moveEvent.clientY)
         const master = place.kind === 'page' ? masterById(document, place.page.masterId) : source.kind === 'move' ? masterById(document, source.masterId) : undefined
         const next: GuideDragView = {
            kind:         source.kind,
            masterId:     master?.id ?? '',
            guideId:      source.kind === 'move' ? source.guideId : null,
            axis:         source.axis,
            mm:           null,
            snapped:      false,
            removing:     source.kind === 'move' && place.kind === 'off',
            clientX:      moveEvent.clientX,
            clientY:      moveEvent.clientY,
            templateName: master?.name ?? '',
         }
         if (place.kind === 'page' && master !== undefined) {
            const drop = landingOf(source.axis, place, master, next.guideId, snapshot, moveEvent.altKey)
            next.mm = drop.mm
            next.snapped = drop.snapped
         }
         last = next
         setDrag(next)
      }

      function handleUp(): void {
         stop()
         if (!isActive) {
            if (source.kind === 'move') selectGuide({ masterId: source.masterId, guideId: source.guideId })
            return
         }
         setDrag(null)
         if (last !== null) release(source, last)
      }

      function handleEscape(keyEvent: KeyboardEvent): void {
         if (keyEvent.key !== 'Escape') return
         keyEvent.preventDefault()
         keyEvent.stopPropagation()
         cancel()
      }

      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
      window.addEventListener('pointercancel', cancel)
      window.addEventListener('keydown', handleEscape, true)
   }

   /** Commits a released drag as one undo step. */
   function release(source: GuideSource, released: GuideDragView): void {
      const master = masterById(documentRef.current, released.masterId)
      if (master === undefined) return
      const masterId = master.id
      const undoKind = typstMasterUndoKind(masterId, 'guides')
      if (source.kind === 'move') {
         const guideId = source.guideId
         if (released.removing) {
            editing.commit(undoKind, document => removeGuide(document, masterId, guideId), { coalesce: false })
            return
         }
         if (released.mm === null) return
         const at = { unit: 'mm', value: released.mm } as const
         // Landing on another guide of its direction merges the two: the one landed on stays, selected.
         const landedOn = guideLyingAt(master, source.axis, at)
         editing.commit(undoKind, document => moveGuide(document, masterId, guideId, at), { coalesce: false })
         selectGuide({ masterId, guideId: landedOn?.id ?? guideId })
         return
      }
      if (released.mm === null) return
      const at = { unit: 'mm', value: released.mm } as const
      const existing = guideLyingAt(master, source.axis, at)
      const guideId = existing?.id ?? crypto.randomUUID()
      if (existing === undefined) {
         editing.commit(undoKind, document => addGuide(document, masterId, { id: guideId, axis: source.axis, at }), { coalesce: false })
      }
      // The selection stays where it was: the new guide only flashes.
      flashGuide({ masterId, guideId })
   }

   function addAt(axis: GuideAxis, clientX: number, clientY: number): void {
      const scroller = scrollRef.current
      if (scroller === null) return
      const place = guidePlaceAt(axis, pageBoxesOf(scroller), clientX, clientY, false, null)
      const master = place.kind === 'page' ? masterById(documentRef.current, place.page.masterId) : undefined
      if (place.kind !== 'page' || master === undefined) return
      if (master.guidesLocked === true) {
         const near = pagePointNear(scroller, clientX, clientY)
         if (near !== null) onRefused(near.page, near.point)
         return
      }
      const drop = landingOf(axis, place, master, null, { regions, snapping, unit: format.unit }, false)
      if (!editing.showGuides) editing.setShowGuides(true)
      release({ kind: 'create', axis }, {
         kind: 'create', masterId: master.id, guideId: null, axis, mm: drop.mm, snapped: drop.snapped, removing: false, clientX, clientY, templateName: master.name,
      })
   }

   function beginFromRuler(side: 'top' | 'left', event: ReactPointerEvent<Element>): void {
      const mark = event.target instanceof Element ? event.target.closest<HTMLElement | SVGElement>('[data-guide-mark]') : null
      const masterId = mark?.dataset.guideMaster
      const guideId = mark?.dataset.guideMark
      // The top ruler marks the vertical guides and drags out horizontal ones; the left ruler the other way round.
      if (masterId !== undefined && guideId !== undefined) begin({ kind: 'move', axis: side === 'top' ? 'vertical' : 'horizontal', masterId, guideId }, event)
      else begin({ kind: 'create', axis: side === 'top' ? 'horizontal' : 'vertical' }, event)
   }

   function beginFromGuide(guide: TypstGuideRef, axis: GuideAxis, event: ReactPointerEvent<Element>): void {
      begin({ kind: 'move', axis, masterId: guide.masterId, guideId: guide.guideId }, event)
   }

   function takeClick(): boolean {
      const wasTaken = clickTaken.current
      clickTaken.current = false
      return wasTaken
   }

   return { drag, flash, beginFromRuler, beginFromGuide, takeClick, addAt }
}
