/*
 * The keys of a guide selected on the Typst page: Delete or Backspace removes it, the arrows across it nudge it one
 * tick of the ruler at the page's zoom (ten with Shift), and Escape lets it go. Nudges of one guide coalesce, so a
 * held key is one undo step, and a percent guide stays a percent. A guide of a locked category takes no change: the
 * key shows the refusal by the guide instead.
 */

// -- React Imports --
import type { KeyboardEvent, RefObject } from 'react'

// -- Context / Hook Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useLengthFormat } from './useLengthFormat'

// -- Type Imports --
import type { PageGuide, PageMaster } from '../lib/typst/model/types'

// -- Utils Imports --
import { pageFrameOf, pagePointNear } from '../lib/typst/canvasPages'
import { isGuideLocked } from '../lib/typst/model/guideCategories'
import { guideMillimetres, guidePositionIn, guidePositionUnit, guidesOf, masterPaperMm, moveGuide, removeGuide } from '../lib/typst/model/guideOperations'
import { typstGuideUndoKind, typstMasterUndoKind } from '../lib/typst/model/undoKinds'
import { PT_PER_MM } from '../lib/typst/pageContentArea'
import { guideExtentPt, guideNudgeDirection, guideNudgeStepMm, nudgedGuideMm } from '../lib/typst/guideGesture'

// #########
// # TYPES #
// #########

interface GuideKeysOptions {
   scrollRef: RefObject<HTMLDivElement | null>
   /** A key refused on locked guides, at a point of a page. */
   onRefused: (page: number, point: { x: number; y: number }) => void
}

export interface TypstGuideKeys {
   /** Runs a key on the selected guide; returns true when it took the key. */
   handleKey: (event: KeyboardEvent<HTMLElement>) => boolean
}

// ###########
// # HELPERS #
// ###########

function isTypingTarget(target: EventTarget | null): boolean {
   if (!(target instanceof Element)) return false
   return target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null
}

/** Gives the focus to the Typst page, whose key handler runs the guide keys, unless the caret sits in a field: a
 *  guide picked from its row in the Guides section then takes Delete and the arrows as one pressed on the page. */
export function handGuideKeysToPage(): void {
   if (isTypingTarget(window.document.activeElement)) return
   window.document.querySelector<HTMLElement>('[data-typst-canvas]')?.focus({ preventScroll: true })
}

/** The first drawn page laid out with the template, where the guide's ruler ticks are read. */
function pageOfMaster(scroller: Element, masterId: string): Element | null {
   return Array.from(scroller.querySelectorAll('[data-page-master]')).find(element => element.getAttribute('data-page-master') === masterId) ?? null
}

// ########
// # HOOK #
// ########

export function useTypstGuideKeys({ scrollRef, onRefused }: GuideKeysOptions): TypstGuideKeys {
   const editing = useTypstEditing()
   const format = useLengthFormat()

   /** The refusal by the guide, on the page at the middle of the view. */
   function refuse(guide: PageGuide, master: PageMaster): void {
      const scroller = scrollRef.current
      if (scroller === null) return
      const box = scroller.getBoundingClientRect()
      const near = pagePointNear(scroller, box.left + box.width / 2, box.top + box.height / 2)
      if (near === null) return
      const at = guideMillimetres(guide, masterPaperMm(master)) * PT_PER_MM
      onRefused(near.page, guide.axis === 'vertical' ? { x: at, y: near.point.y } : { x: near.point.x, y: at })
   }

   function handleKey(event: KeyboardEvent<HTMLElement>): boolean {
      const selected = editing.selectedGuide
      if (selected === null || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return false
      const master = editing.document.masters.find(candidate => candidate.id === selected.masterId)
      const guide = master === undefined ? undefined : guidesOf(master).find(candidate => candidate.id === selected.guideId)
      if (master === undefined || guide === undefined) return false
      const { masterId, guideId } = selected
      const isLocked = isGuideLocked(editing.document, guide)
      if (event.key === 'Escape') {
         event.preventDefault()
         editing.selectGuide(null)
         return true
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
         event.preventDefault()
         if (isLocked) refuse(guide, master)
         else editing.commit(typstMasterUndoKind(masterId, 'guides'), document => removeGuide(document, masterId, guideId), { coalesce: false })
         return true
      }
      const direction = guideNudgeDirection(event.key, guide.axis)
      if (direction === null) return false
      event.preventDefault()
      if (isLocked) {
         refuse(guide, master)
         return true
      }
      const scroller = scrollRef.current
      const element = scroller === null ? null : pageOfMaster(scroller, masterId)
      const index = element === null ? null : Number(element.getAttribute('data-page-index'))
      const frame = scroller === null || index === null ? null : pageFrameOf(scroller, index)
      const heightPt = Number(element?.getAttribute('data-page-height-pt') ?? 0)
      const widthPt = Number(element?.getAttribute('data-page-width-pt') ?? 0)
      if (frame === null) return true
      const step = guideNudgeStepMm(format.unit, frame.pxPerPt, event.shiftKey)
      const extentMm = guideExtentPt(guide.axis, { widthPt, heightPt }) / PT_PER_MM
      const paper = masterPaperMm(master)
      const value = nudgedGuideMm(guideMillimetres(guide, paper), direction, step, extentMm)
      const at = guidePositionIn(guidePositionUnit(guide.at), value, guide.axis, paper)
      editing.commit(typstGuideUndoKind(masterId, guideId), document => moveGuide(document, masterId, guideId, at))
      return true
   }

   return { handleKey }
}
