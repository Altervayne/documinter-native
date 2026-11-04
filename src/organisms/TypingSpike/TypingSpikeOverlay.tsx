/*
 * The typing spike's overlay, mounted only behind its developer switch (lib/typst/typingSpike/spikeFlag.ts). A click
 * on printed text puts a caret there from the compile's text geometry; typing goes through a hidden input into the
 * one commit path, with the keydown as the latency trace's origin and the caret's page as its closing page. The caret
 * is drawn from the shown compile, the model's offset rebased into the text that compile printed, so it moves only
 * when a page carrying the edit lands. The console API (useTypingSpikeProbes.ts) drives and logs the rest.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { RefObject } from 'react'

// -- Lib / Context Imports --
import { editText } from '../../lib/typst/model/textEdits'
import { typstTextUndoKind } from '../../lib/typst/model/undoKinds'
import { afterNextPaint, isPerfTraceEnabled, noteEditOrigin, nowMs, setTracePage } from '../../lib/typst/perfTrace'
import { priorityPageOf, setPriorityPage } from '../../lib/typst/priorityPage'
import { caretPlace, fieldAtPoint, printingOfCaret, type CaretPlace, type FieldPrinting } from '../../lib/typst/typingSpike/caretGeometry'
import { spikeKeyAction } from '../../lib/typst/typingSpike/caretKeys'
import { modelField, offsetAcross } from '../../lib/typst/typingSpike/fieldText'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { HAS_EDIT_CONTEXT, useTypingSpikeInput } from './useTypingSpikeInput'
import { useTypingSpikeProbes } from './useTypingSpikeProbes'

// -- Type Imports --
import type { TypstPreviewResult } from '../../lib/typst/compilePreview'
import type { TextSplice } from '../../lib/typst/model/textEdits'
import type { TypstDocument } from '../../lib/typst/model/types'

// #########
// # TYPES #
// #########

/** The caret: its field, the copy and the page of the printing it was placed in, its offset in the model, whether a
 *  boundary at a soft line break is drawn at the end of the line above, and the x a run of Up and Down aims for. */
export interface SpikeCaret {
   node:       string
   field:      string
   copy?:      number[]
   page:       number
   offset:     number
   prefersEnd: boolean
   goalX:      number | null
}

interface CaretBox {
   page:   number
   x:      number
   top:    number
   height: number
}

interface TypingSpikeOverlayProps {
   scrollRef:     RefObject<HTMLDivElement | null>
   shown:         TypstPreviewResult | null
   shownDocument: TypstDocument | null
}

// ###########
// # HELPERS #
// ###########

/** Where a caret place stands on its page, in page points. */
function caretBoxOf(printing: FieldPrinting, place: CaretPlace): CaretBox {
   const line = printing[place.entry].lines[place.line]
   return { page: printing[place.entry].page, x: place.x, top: line.top, height: line.height }
}

// #############
// # COMPONENT #
// #############

export function TypingSpikeOverlay({ scrollRef, shown, shownDocument }: TypingSpikeOverlayProps) {
   const editing = useTypstEditing()
   const [caret, setCaret] = useState<SpikeCaret | null>(null)
   // The canvas the caret was placed on, whose page boxes the caret is drawn in.
   const [canvas, setCanvas] = useState<HTMLElement | null>(null)
   const caretRef = useRef<HTMLDivElement | null>(null)
   // The last refusal logged, so a held key logs it once.
   const refusalRef = useRef<string | null>(null)
   const fields = shown?.textGeometry ?? []
   const current = caret === null ? null : modelField(editing.document, caret.node, caret.field)
   const shownText = caret === null || shownDocument === null ? null : modelField(shownDocument, caret.node, caret.field)?.text ?? null
   const printing = caret === null ? null : printingOfCaret(fields, caret.node, caret.field, caret.copy, caret.page)
   // While the shown compile lags the model, the caret stands at the model's offset rebased into the printed text.
   const place = caret === null || current === null || shownText === null || printing === null
      ? null
      : caretPlace(printing, offsetAcross(current.text, shownText, caret.offset), caret.prefersEnd)
   const box = printing === null || place === null ? null : caretBoxOf(printing, place)
   const pageSize = box === null ? undefined : shown?.pages[box.page]
   const pageElement = box === null ? null : canvas?.querySelector<HTMLElement>(`[data-page-index="${box.page}"]`) ?? null
   const lostReason = caret === null ? null
      : current === null ? 'the field is gone from the model'
      : shownText === null ? 'the field is not in the shown compile yet'
      : printing === null ? 'the field has no geometry in the shown compile'
      : box === null ? 'the field printed no character'
      : pageElement === null ? `page ${box.page + 1} is not on screen`
      : pageSize === undefined ? 'the page size is unknown'
      : null

   useEffect(() => {
      if (lostReason !== null) console.log(`[typing-spike] caret box lost: ${lostReason}; the input keeps the keys`)
   }, [lostReason])

   useEffect(() => { setPriorityPage(priorityPageOf(pageElement)); return () => setPriorityPage(null) }, [pageElement, shown])

   function commitSplice(splice: TextSplice, timeStamp: number): void {
      if (caret === null || current === null) return
      if (isPerfTraceEnabled()) noteEditOrigin(timeStamp)
      // The page the caret is drawn on: a field that moved pages is traced where it now prints.
      setTracePage(box?.page ?? caret.page)
      // Rendered in the input's own task: an EditContext update is not a discrete event to React, so its render
      // would otherwise wait for a scheduler task. The commit still goes through the one commit path.
      flushSync(() => {
         editing.commit(typstTextUndoKind(caret.node, current.ref), document => editText(document, { nodeId: caret.node, field: current.ref, splice }))
         setCaret({ ...caret, offset: splice.offset + splice.insert.length, prefersEnd: false, goalX: null })
      })
      refusalRef.current = null
      afterNextPaint(() => console.log(`[typing-spike] keydown to caret frame ${(nowMs() - timeStamp).toFixed(1)} ms`))
   }

   function leave(): void {
      setCaret(null)
      setTracePage(null)
      refusalRef.current = null
      // The canvas takes the keys back.
      scrollRef.current?.focus({ preventScroll: true })
      console.log('[typing-spike] caret removed')
   }

   function handleKey(event: KeyboardEvent, edit: (splice: TextSplice) => void): boolean {
      if (caret === null || current === null) return false
      const action = spikeKeyAction(event, caret, { modelText: current.text, shownText, printing })
      if (action === null) return false
      if (action.kind === 'refuse' && action.reason !== refusalRef.current) console.log(`[typing-spike] ${event.key} refused: ${action.reason}`)
      refusalRef.current = action.kind === 'refuse' ? action.reason : null
      if (action.kind === 'leave') leave()
      if (action.kind === 'splice') edit(action.splice)
      if (action.kind === 'move') setCaret({ ...caret, ...action.spot })
      return true
   }

   const { attach, onKeyDown, textareaProps, type, focus, isComposing } = useTypingSpikeInput({
      rootRef:  scrollRef,
      offset:   caret?.offset ?? null,
      text:     current?.text ?? null,
      onSplice: commitSplice,
      onOffset: offset => { if (caret !== null && offset !== caret.offset) setCaret({ ...caret, offset, prefersEnd: false, goalX: null }) },
      onKey:    handleKey,
      boundsOf: () => caretRef.current?.getBoundingClientRect() ?? null,
   })

   useTypingSpikeProbes({ scrollRef, shown, shownDocument, caret, modelLength: current?.text.length ?? 0, isComposing, type })

   const placeCaret = useEffectEvent((event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-page-index]') : null
      if (target === null || shownDocument === null) {
         console.log(`[typing-spike] click ignored: ${target === null ? 'not on a page' : 'no drawn document yet'}`)
         return
      }
      const page = Number(target.dataset.pageIndex)
      const widthPt = Number(target.dataset.pageWidthPt)
      const rect = target.getBoundingClientRect()
      const scale = rect.width / widthPt
      const textOf = (node: string, field: string): string | null => modelField(shownDocument, node, field)?.text ?? null
      const pointX = (event.clientX - rect.left) / scale
      const pointY = (event.clientY - rect.top) / scale
      const hit = fieldAtPoint(fields, page, pointX, pointY, textOf)
      const model = hit === null ? null : modelField(editing.document, hit.node, hit.field)
      const printed = hit === null ? null : textOf(hit.node, hit.field)
      const onPage = fields.filter(geometry => geometry.page === page).length
      console.log(`[typing-spike] click on page ${page} at ${pointX.toFixed(1)}, ${pointY.toFixed(1)} pt: ${fields.length} fields in the geometry, ${onPage} on this page`)
      if (hit === null || model === null || printed === null) {
         console.log(`[typing-spike] click ignored: ${hit === null ? 'no text field under the click' : `field ${hit.node}.${hit.field} not found in the ${model === null ? 'model' : 'drawn document'}`}`)
         return
      }
      console.log(`[typing-spike] caret in ${hit.node}.${hit.field} at ${hit.offset}`)
      setCanvas(target.closest<HTMLElement>('[data-typst-canvas]'))
      setCaret({
         node:       hit.node,
         field:      hit.field,
         ...(hit.copy === undefined ? {} : { copy: hit.copy }),
         page:       hit.printing[hit.entry].page,
         offset:     offsetAcross(printed, model.text, hit.offset),
         prefersEnd: false,
         goalX:      null,
      })
      refusalRef.current = null
      // The click that follows selects the node and focuses the canvas; the input takes the focus back after it.
      setTimeout(focus, 0)
   })

   useEffect(() => {
      const root = scrollRef.current
      if (root === null) {
         console.log('[typing-spike] no canvas to listen on')
         return
      }
      const onPointerUp = (event: PointerEvent): void => placeCaret(event)
      root.addEventListener('pointerup', onPointerUp)
      console.log(`[typing-spike] on: click printed text to type; input ${HAS_EDIT_CONTEXT ? 'EditContext' : 'hidden textarea'}`)
      return () => root.removeEventListener('pointerup', onPointerUp)
   }, [scrollRef])

   const at = box === null || pageSize === undefined ? null : {
      left:   `${(box.x / pageSize.widthPt) * 100}%`,
      top:    `${(box.top / pageSize.heightPt) * 100}%`,
      height: `${(box.height / pageSize.heightPt) * 100}%`,
   }
   // The input stays mounted, outside the page, for as long as there is a caret: a page swap or a lost caret box
   // never takes the focus off it. It stands over the drawn caret.
   return (
      <>
         {caret !== null && (HAS_EDIT_CONTEXT ? (
            <div ref={attach} tabIndex={-1} onKeyDown={onKeyDown} className="pointer-events-none fixed w-px opacity-0 outline-none" />
         ) : (
            <textarea ref={attach} {...textareaProps} aria-hidden="true" className="pointer-events-none fixed w-px resize-none overflow-hidden border-0 p-0 opacity-0" />
         ))}
         {at !== null && pageElement !== null && createPortal(
            <div ref={caretRef} aria-hidden="true" className="pointer-events-none absolute z-30 w-[1.5px] bg-accent-fill" style={at} />,
            pageElement,
         )}
      </>
   )
}
