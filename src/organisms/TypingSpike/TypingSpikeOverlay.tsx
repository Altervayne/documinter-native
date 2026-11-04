/*
 * The typing spike's overlay, mounted only behind its developer switch (lib/typst/typingSpike/spikeFlag.ts). A click
 * on printed text puts a caret there from the compile's text geometry; typing goes through a hidden input into the
 * one commit path, with the keydown as the latency trace's origin and the caret's page as its closing page. The caret
 * is drawn from the shown compile, the model's offset rebased into the text that compile printed, so it moves only
 * when a page carrying the edit lands. The console API (useTypingSpikeProbes.ts) drives and logs the rest.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'
import { createPortal } from 'react-dom'
import type { RefObject } from 'react'

// -- Lib / Context Imports --
import { editText } from '../../lib/typst/model/textEdits'
import { typstTextUndoKind } from '../../lib/typst/model/undoKinds'
import { afterNextPaint, isPerfTraceEnabled, noteEditOrigin, nowMs, setTracePage } from '../../lib/typst/perfTrace'
import { caretAt, fieldAtPoint, printingsOf } from '../../lib/typst/typingSpike/caretGeometry'
import { modelField, offsetAcross } from '../../lib/typst/typingSpike/fieldText'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { HAS_EDIT_CONTEXT, useTypingSpikeInput } from './useTypingSpikeInput'
import { useTypingSpikeProbes } from './useTypingSpikeProbes'

// -- Type Imports --
import type { FieldGeometry, TypstPreviewResult } from '../../lib/typst/compilePreview'
import type { TextSplice } from '../../lib/typst/model/textEdits'
import type { TypstDocument } from '../../lib/typst/model/types'

// #########
// # TYPES #
// #########

/** The caret: its field, the copy and the page of the printing it was placed in, and its offset in the model. */
export interface SpikeCaret {
   node:   string
   field:  string
   copy?:  number[]
   page:   number
   offset: number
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

/** Where the caret of an offset of the shown text stands, in page points, on the printing the caret was placed in. */
function caretBoxOf(fields: readonly FieldGeometry[], caret: SpikeCaret, shownOffset: number): CaretBox | null {
   const printings = printingsOf(fields, caret.node, caret.field).filter(printing => (printing[0].copy ?? []).join('.') === (caret.copy ?? []).join('.'))
   const printing = printings.find(pages => pages.some(page => page.page === caret.page)) ?? printings[0]
   const place = printing === undefined ? null : caretAt(printing, shownOffset)
   if (printing === undefined || place === null) return null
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
   const fields = shown?.textGeometry ?? []
   const current = caret === null ? null : modelField(editing.document, caret.node, caret.field)
   const shownText = caret === null || shownDocument === null ? null : modelField(shownDocument, caret.node, caret.field)?.text ?? null
   const box = caret === null || current === null || shownText === null ? null : caretBoxOf(fields, caret, offsetAcross(current.text, shownText, caret.offset))
   const boxPage = box?.page ?? null
   const pageSize = boxPage === null ? undefined : shown?.pages[boxPage]
   const pageElement = boxPage === null ? null : canvas?.querySelector<HTMLElement>(`[data-page-index="${boxPage}"]`) ?? null

   function commitSplice(splice: TextSplice, timeStamp: number): void {
      if (caret === null || current === null) return
      if (isPerfTraceEnabled()) noteEditOrigin(timeStamp)
      setTracePage(caret.page)
      editing.commit(typstTextUndoKind(caret.node, current.ref), document => editText(document, { nodeId: caret.node, field: current.ref, splice }))
      setCaret({ ...caret, offset: splice.offset + splice.insert.length })
      afterNextPaint(() => console.log(`[typing-spike] keydown to caret frame ${(nowMs() - timeStamp).toFixed(1)} ms`))
   }

   const { attach, onKeyDown, textareaProps, type, focus, isComposing } = useTypingSpikeInput({
      offset:   caret?.offset ?? null,
      text:     current?.text ?? null,
      onSplice: commitSplice,
      onOffset: offset => { if (caret !== null && offset !== caret.offset) setCaret({ ...caret, offset }) },
      onEscape: () => {
         setCaret(null)
         setTracePage(null)
      },
   })

   useTypingSpikeProbes({ scrollRef, shown, shownDocument, caret, modelLength: current?.text.length ?? 0, isComposing, type })

   const placeCaret = useEffectEvent((event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-page-index]') : null
      if (target === null || shownDocument === null) return
      const page = Number(target.dataset.pageIndex)
      const widthPt = Number(target.dataset.pageWidthPt)
      const rect = target.getBoundingClientRect()
      const scale = rect.width / widthPt
      const textOf = (node: string, field: string): string | null => modelField(shownDocument, node, field)?.text ?? null
      const hit = fieldAtPoint(fields, page, (event.clientX - rect.left) / scale, (event.clientY - rect.top) / scale, textOf)
      const model = hit === null ? null : modelField(editing.document, hit.node, hit.field)
      const printed = hit === null ? null : textOf(hit.node, hit.field)
      if (hit === null || model === null || printed === null) return
      setCanvas(target.closest<HTMLElement>('[data-typst-canvas]'))
      setCaret({ node: hit.node, field: hit.field, ...(hit.copy === undefined ? {} : { copy: hit.copy }), page: hit.printing[hit.entry].page, offset: offsetAcross(printed, model.text, hit.offset) })
      // The click that follows selects the node and focuses the canvas; the input takes the focus back after it.
      setTimeout(focus, 0)
   })

   useEffect(() => {
      const root = scrollRef.current
      if (root === null) return
      const onPointerUp = (event: PointerEvent): void => placeCaret(event)
      root.addEventListener('pointerup', onPointerUp)
      console.log(`[typing-spike] on: click printed text to type; input ${HAS_EDIT_CONTEXT ? 'EditContext' : 'hidden textarea'}`)
      return () => root.removeEventListener('pointerup', onPointerUp)
   }, [scrollRef])

   if (box === null || pageElement === null || pageSize === undefined) return null
   const at = {
      left:   `${(box.x / pageSize.widthPt) * 100}%`,
      top:    `${(box.top / pageSize.heightPt) * 100}%`,
      height: `${(box.height / pageSize.heightPt) * 100}%`,
   }
   return createPortal(
      <>
         <div aria-hidden="true" className="pointer-events-none absolute z-30 w-[1.5px] bg-accent-fill" style={at} />
         {HAS_EDIT_CONTEXT ? (
            <div ref={attach} tabIndex={-1} onKeyDown={onKeyDown} className="pointer-events-none absolute w-px opacity-0 outline-none" style={at} />
         ) : (
            <textarea ref={attach} {...textareaProps} aria-hidden="true" className="pointer-events-none absolute w-px resize-none overflow-hidden border-0 p-0 opacity-0" style={at} />
         )}
      </>,
      pageElement,
   )
}
