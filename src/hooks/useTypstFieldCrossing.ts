/*
 * The keys that leave a text field for another while text is typed on the page. An arrow at the edge of its field goes
 * to the neighbouring field in reading order (an image on the way is selected, and the next arrow goes past it), and
 * Tab and Shift+Tab walk the fields the document's density level names. It runs before the caret's own keys and takes
 * only what they would leave unmoved.
 */

// -- React Imports --
import type { KeyboardEvent } from 'react'

// -- Context Imports --
import { useTypstEditing, type TypstTextEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { arrowStepOf, caretCrossing, crossingSpot, tabStepOf, type CaretCrossing, type CaretKeyField, type CaretSelection } from '../lib/typst/caretNavigation'
import { densityOf } from '../lib/typst/model/density'
import { geometryKeyOf, modelFieldOf } from '../lib/typst/pageTextField'
import { printingOfCaret } from '../lib/typst/textGeometry'
import { readingOrder, tabLanding, tabTarget, type FieldStop } from '../lib/typst/typableFields'

// -- Type Imports --
import type { FieldGeometry, TypstPreviewResult } from '../lib/typst/compilePreview'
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
}

/** A field the caret lands in: its text and printing as the keys read them, and the page the landing draws on. */
interface Landing {
   field: CaretKeyField
   page:  number
}

// ###########
// # HELPERS #
// ###########

/** The text and the first printing of a field, in the model and in the shown compile. */
function landingOf(document: TypstDocument, shownDocument: TypstDocument | null, pages: readonly FieldGeometry[], stop: FieldStop): Landing | null {
   const key = geometryKeyOf(document, stop.nodeId, stop.field)
   const model = key === null ? null : modelFieldOf(document, stop.nodeId, key)
   if (key === null || model === null) return null
   const shownKey = shownDocument === null ? null : geometryKeyOf(shownDocument, stop.nodeId, stop.field)
   const shownText = shownKey === null || shownDocument === null ? null : modelFieldOf(shownDocument, stop.nodeId, shownKey)?.text ?? null
   const fields = shownKey === null ? [] : pages.filter(entry => entry.node === stop.nodeId && entry.field === shownKey)
   const first = fields[0]
   const printing = first === undefined || shownKey === null ? null : printingOfCaret(fields, stop.nodeId, shownKey, stop.copy ?? undefined, first.page)
   return { field: { modelText: model.text, shownText, printing }, page: first?.page ?? 0 }
}

/** The page a landing in a printing draws on: its first page going forward, its last going back. */
function pageOfLanding(landing: Landing, step: -1 | 1): number {
   const printing = landing.field.printing
   const entry = printing === null ? undefined : step === -1 ? printing[printing.length - 1] : printing[0]
   return entry?.page ?? landing.page
}

// ########
// # HOOK #
// ########

/** The crossing keys, for the text keys' first pass; true when one took the key. */
export function useTypstFieldCrossing({ text, mode, shownResult, shownDocument }: FieldCrossingOptions): (event: KeyboardEvent<HTMLElement>) => boolean {
   const editing = useTypstEditing()
   const { document } = editing

   function enter(stop: FieldStop, selectionIn: (landing: Landing) => CaretSelection, step: -1 | 1): boolean {
      const landing = landingOf(document, shownDocument, shownResult?.textGeometry ?? [], stop)
      if (landing === null) return false
      const target: TypstTextEditing = { nodeId: stop.nodeId, field: stop.field, copy: stop.copy }
      const page = pageOfLanding(landing, step)
      editing.startEditing(target)
      editing.select(stop.nodeId, page, stop.copy)
      text.store.set({ target, selection: selectionIn(landing), page, serial: (text.store.get()?.serial ?? 0) + 1 })
      text.inputRef.current?.focus({ preventScroll: true })
      return true
   }

   /** The neighbouring stop in reading order, entered or (an image) selected. */
   function crossTo(fromNodeId: NodeId, fromField: TypstTextEditing['field'] | null, crossing: CaretCrossing, surface: HTMLElement): boolean {
      const order = readingOrder(document, shownResult?.textGeometry ?? [])
      const index = order.findIndex(stop => stop.nodeId === fromNodeId && (fromField === null ? stop.kind === 'image' : stop.kind === 'field' && JSON.stringify(stop.field) === JSON.stringify(fromField)))
      const next = index === -1 ? undefined : order[index + crossing.step]
      if (next === undefined) return false
      if (next.kind === 'image') {
         editing.select(next.nodeId)
         surface.focus({ preventScroll: true })
         return true
      }
      return enter(next, landing => {
         const spot = crossingSpot(crossing, landing.field)
         return { anchor: spot.offset, caret: spot }
      }, crossing.step)
   }

   return event => {
      if (mode !== 'content') return false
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
         event.preventDefault()
         const stop = tabTarget(document, densityOf(document), shownResult?.textGeometry ?? [], edited.target, tabStep)
         if (stop !== null) {
            const end = tabLanding(stop) === 'select' ? Number.POSITIVE_INFINITY : 0
            enter(stop, landing => ({ anchor: 0, caret: { offset: Math.min(end, landing.field.modelText.length), prefersEnd: false, goalX: null } }), 1)
         }
         return true
      }
      const live = liveFieldOf(edited, text.store.get())
      const { selection, page } = resolvedCaretState(live, text.store.get())
      const printing = printingOfCaret(live.fields, live.target.nodeId, live.key, live.target.copy ?? undefined, page)
      const crossing = caretCrossing(event, selection, { modelText: live.modelText, shownText: live.shownText, printing })
      if (crossing === null || !crossTo(edited.target.nodeId, edited.target.field, crossing, surface)) return false
      event.preventDefault()
      return true
   }
}
