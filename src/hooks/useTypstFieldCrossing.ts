/*
 * The keys that leave a text field for another while text is typed on the page, in content mode and in template mode
 * over the fields each types. Left and Right at the edge of a field go to the neighbouring field in reading order (an
 * image on the way is selected, and the next arrow goes past it); Up and Down at its first or last line go to the
 * field printed nearest above or below, at the x the run of them aims for (verticalCrossing.ts). Tab and Shift+Tab
 * walk the fields the document's density level names (in template mode, every field of the template); in a list item
 * Tab and Shift+Tab indent and outdent it (the structure keys) and cross only where it cannot go in or out. It runs
 * before the caret's own keys and takes only what they would leave unmoved. The field to go to comes
 * from the document's order, so a field on a page whose fields the shown compile did not walk is entered all the
 * same: its page is asked for (fieldPages.ts), the caret is drawn there once the compile bringing it lands, and the
 * field is scrolled into view when it is off screen.
 */

// -- React Imports --
import type { KeyboardEvent } from 'react'

// -- Context Imports --
import { useTypstEditing, type TypstTextEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { arrowStepOf, caretCrossing, crossingSpot, tabStepOf, type CaretCrossing, type CaretKeyField, type CaretSelection } from '../lib/typst/caretNavigation'
import { densityOf } from '../lib/typst/model/density'
import { canIndentItem } from '../lib/typst/model/listIndent'
import { noteCrossingPage } from '../lib/typst/fieldPages'
import { geometryKeyOf, modelFieldOf } from '../lib/typst/pageTextField'
import { caretRectAt, printingOfCaret, rebaseBetween } from '../lib/typst/textGeometry'
import { readingOrder, stopIndexOf, tabLanding, tabTarget, type FieldStop, type ReadingStop } from '../lib/typst/typableFields'
import { verticalNeighbour } from '../lib/typst/verticalCrossing'

// -- Type Imports --
import type { ClickRegion, FieldGeometry, TypstPreviewResult } from '../lib/typst/compilePreview'
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'
import { liveFieldOf, resolvedCaretState, type TypstTextEditingControls } from './useTypstTextEditing'

// #########
// # TYPES #
// #########

interface FieldCrossingOptions {
   text:          TypstTextEditingControls
   mode:          CanvasMode
   shownResult:   TypstPreviewResult | null
   shownDocument: TypstDocument | null
   /** The open tab's key, under which the crossed-to page is asked for. */
   documentKey:   string
}

/** A field the caret lands in: its text and printing as the keys read them, and the page the landing draws on. */
interface Landing {
   field: CaretKeyField
   page:  number
}

/** A box on a page, in page points. */
interface PageBox {
   page:   number
   x:      number
   y:      number
   width:  number
   height: number
}

// ###########
// # HELPERS #
// ###########

/** The text of a field in the model and in the shown compile, and the printing of the stop's copy and print. */
function landingOf(document: TypstDocument, shownDocument: TypstDocument | null, pages: readonly FieldGeometry[], stop: FieldStop): Landing | null {
   const key = geometryKeyOf(document, stop.nodeId, stop.field)
   const model = key === null ? null : modelFieldOf(document, stop.nodeId, key)
   if (key === null || model === null) return null
   const shownKey = shownDocument === null ? null : geometryKeyOf(shownDocument, stop.nodeId, stop.field)
   const shownText = shownKey === null || shownDocument === null ? null : modelFieldOf(shownDocument, stop.nodeId, shownKey)?.text ?? null
   const fields = shownKey === null ? [] : pages.filter(entry => entry.node === stop.nodeId && entry.field === shownKey)
   const first = fields[0]
   const printing = first === undefined || shownKey === null ? null : printingOfCaret(fields, stop.nodeId, shownKey, stop.copy ?? undefined, first.page, stop.print)
   return { field: { modelText: model.text, shownText, printing }, page: first?.page ?? 0 }
}

/** The page a landing in a printing draws on: its first page going forward, its last going back. */
function pageOfLanding(landing: Landing, step: -1 | 1): number {
   const printing = landing.field.printing
   const entry = printing === null ? undefined : step === -1 ? printing[printing.length - 1] : printing[0]
   return entry?.page ?? landing.page
}

/** The box of a node on its first page going forward, its last going back: where a field the shown compile placed
 *  no text of sits. */
function nodeBoxOf(regions: readonly ClickRegion[], nodeId: NodeId, step: -1 | 1): PageBox | null {
   let found: ClickRegion | null = null
   for (const region of regions) {
      if (region.id !== nodeId) continue
      if (found === null || (step === 1 ? region.page < found.page : region.page > found.page)) found = region
   }
   return found === null ? null : { page: found.page, x: found.x, y: found.y, width: found.width, height: found.height }
}

/** Scrolls the canvas smoothly so a box of a page is in view, the box in the middle on each axis it was out of; a
 *  box already in view leaves the scroll alone. */
export function revealPageBox(scroller: HTMLElement, box: PageBox): void {
   const pageElement = scroller.querySelector<HTMLElement>(`[data-page-index="${box.page}"]`)
   const widthPt = Number(pageElement?.dataset.pageWidthPt)
   if (pageElement === null || !(widthPt > 0)) return
   const pageRect = pageElement.getBoundingClientRect()
   const scale = pageRect.width / widthPt
   if (!(scale > 0)) return
   const view = scroller.getBoundingClientRect()
   const left = pageRect.left + box.x * scale
   const top = pageRect.top + box.y * scale
   const width = box.width * scale
   const height = box.height * scale
   const isInViewVertically = top >= view.top && top + height <= view.bottom
   const isInViewHorizontally = left >= view.left && left + width <= view.right
   if (isInViewVertically && isInViewHorizontally) return
   scroller.scrollTo({
      top:      isInViewVertically ? scroller.scrollTop : Math.max(0, scroller.scrollTop + top - view.top - (scroller.clientHeight - height) / 2),
      left:     isInViewHorizontally ? scroller.scrollLeft : Math.max(0, scroller.scrollLeft + left - view.left - (scroller.clientWidth - width) / 2),
      behavior: 'smooth',
   })
}

// ########
// # HOOK #
// ########

/** The crossing keys, for the text keys' first pass; true when one took the key. */
export function useTypstFieldCrossing({ text, mode, shownResult, shownDocument, documentKey }: FieldCrossingOptions): (event: KeyboardEvent<HTMLElement>) => boolean {
   const editing = useTypstEditing()
   const { document } = editing
   // Template mode crosses the fields of the template it edits.
   const templateId = mode === 'template' ? editing.templateMode : null

   /** Enters a field. Without a printing in the shown compile, the field's node box gives its page, whose fields are
    *  asked for. */
   function enter(stop: FieldStop, selectionIn: (landing: Landing) => CaretSelection, step: -1 | 1, surface: HTMLElement): boolean {
      const landing = landingOf(document, shownDocument, shownResult?.textGeometry ?? [], stop)
      if (landing === null) return false
      const target: TypstTextEditing = { nodeId: stop.nodeId, field: stop.field, copy: stop.copy, ...(stop.print === undefined ? {} : { print: stop.print }) }
      const { printing, modelText, shownText } = landing.field
      const nodeBox = printing === null ? nodeBoxOf(shownResult?.clickMap ?? [], stop.nodeId, step) : null
      const page = nodeBox?.page ?? pageOfLanding(landing, step)
      const selection = selectionIn(landing)
      editing.startEditing(target)
      editing.select(stop.nodeId, page, stop.copy)
      text.store.set({ target, selection, page, serial: (text.store.get()?.serial ?? 0) + 1 })
      noteCrossingPage(documentKey, printing === null ? page : null)
      text.inputRef.current?.focus({ preventScroll: true })
      const caretRect = printing === null || shownText === null
         ? null
         : caretRectAt(printing, rebaseBetween(modelText, shownText, selection.caret.offset), selection.caret.prefersEnd)
      const box = caretRect === null ? nodeBox : { page: caretRect.page, x: caretRect.x, y: caretRect.top, width: 0, height: caretRect.height }
      if (box !== null) revealPageBox(surface, box)
      return true
   }

   /** The neighbouring stop, entered or (an image) selected: in reading order, or printed nearest above or below for a
    *  vertical crossing that leaves from a line. */
   function crossTo(fromNodeId: NodeId, from: TypstTextEditing | null, crossing: CaretCrossing, surface: HTMLElement): boolean {
      const pages = shownResult?.textGeometry ?? []
      const order = readingOrder(document, pages, mode, templateId)
      const index = from === null ? order.findIndex(stop => stop.nodeId === fromNodeId && stop.kind === 'image') : stopIndexOf(order, from)
      const { line, goalX } = crossing
      let next: ReadingStop | undefined
      if (index !== -1 && line !== undefined && goalX !== null) next = verticalNeighbour(document, order, index, line, goalX, crossing.step, pages, shownResult?.clickMap ?? [])
      else if (index !== -1) next = order[index + crossing.step]
      if (next === undefined) return false
      if (next.kind === 'image') {
         editing.select(next.nodeId)
         surface.focus({ preventScroll: true })
         return true
      }
      return enter(next, landing => {
         const spot = crossingSpot(crossing, landing.field)
         return { anchor: spot.offset, caret: spot }
      }, crossing.step, surface)
   }

   return event => {
      const surface = event.currentTarget
      const edited = text.field
      if (edited === null) {
         const arrow = arrowStepOf(event)
         if (arrow === null || editing.selectedId === null) return false
         if (!crossTo(editing.selectedId, null, { step: arrow.step, isVertical: arrow.isVertical, goalX: null }, surface)) return false
         event.preventDefault()
         return true
      }
      const tabStep = tabStepOf(event)
      if (tabStep !== null) {
         const { field: ref, nodeId } = edited.target
         if (ref.kind === 'listItem' && canIndentItem(document, nodeId, ref.itemId, tabStep)) return false
         event.preventDefault()
         const stop = tabTarget(document, densityOf(document), shownResult?.textGeometry ?? [], edited.target, tabStep, mode, templateId)
         if (stop !== null) {
            const end = tabLanding(stop) === 'select' ? Number.POSITIVE_INFINITY : 0
            enter(stop, landing => ({ anchor: 0, caret: { offset: Math.min(end, landing.field.modelText.length), prefersEnd: false, goalX: null } }), 1, surface)
         }
         return true
      }
      const live = liveFieldOf(edited, text.store.get())
      const { selection, page } = resolvedCaretState(live, text.store.get())
      const printing = printingOfCaret(live.fields, live.target.nodeId, live.key, live.target.copy ?? undefined, page, live.target.print)
      const crossing = caretCrossing(event, selection, { modelText: live.modelText, shownText: live.shownText, printing })
      if (crossing === null || !crossTo(edited.target.nodeId, edited.target, crossing, surface)) return false
      event.preventDefault()
      return true
   }
}
