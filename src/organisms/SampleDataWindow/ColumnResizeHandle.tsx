/*
 * The right edge of a Sample data table column. A drag resizes it, with a dashed guide down the table and the width
 * beside it; a double-click fits the column to its content and shows the fitted width a moment. The guide and the
 * readout live in the handle, so they follow the edge as the column grows.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { DRAG_MAX, DRAG_MIN } from '../../lib/typst/press/sampleTableLayout'

// #########
// # TYPES #
// #########

interface ColumnResizeHandleProps {
   width:    number
   /** Every width the drag passes through, before it is released. */
   onResize: (width: number) => void
   /** The released width; a press that moved nothing commits nothing. */
   onCommit: (width: number) => void
   onCancel: () => void
   /** Fits the column to its content and returns the width it took. */
   onFit:    () => number
}

interface DragSession {
   startX:     number
   startWidth: number
   width:      number
}

const FIT_READOUT_MS = 1400

// ##########
// # HANDLE #
// ##########

export function ColumnResizeHandle({ width, onResize, onCommit, onCancel, onFit }: ColumnResizeHandleProps) {
   const { t } = useLang()
   const session = useRef<DragSession | null>(null)
   // The height of the table's scroller while a drag runs (the guide's length), null otherwise.
   const [guideHeight, setGuideHeight] = useState<number | null>(null)
   const [fitted, setFitted] = useState<{ px: number; serial: number } | null>(null)

   useEffect(() => {
      if (fitted === null) return
      const timer = setTimeout(() => setFitted(null), FIT_READOUT_MS)
      return () => clearTimeout(timer)
   }, [fitted])

   function end(commits: boolean): void {
      const current = session.current
      session.current = null
      setGuideHeight(null)
      if (current === null) return
      if (commits && current.width !== current.startWidth) onCommit(current.width)
      else onCancel()
   }

   const readout = guideHeight !== null ? `${width} px` : fitted !== null ? t.typstDataFitWidth.replace('{px}', String(fitted.px)) : null
   return (
      <div
         className={`sample-grid-handle ${guideHeight !== null ? 'is-dragging' : ''} ${fitted !== null ? 'is-fitted' : ''}`}
         title={t.typstDataResizeHint}
         onPointerDown={event => {
            if (event.button !== 0) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            session.current = { startX: event.clientX, startWidth: width, width }
            setFitted(null)
            setGuideHeight(event.currentTarget.closest('[data-sample-grid-scroll]')?.clientHeight ?? 0)
         }}
         onPointerMove={event => {
            const current = session.current
            if (current === null) return
            const next = Math.max(DRAG_MIN, Math.min(DRAG_MAX, Math.round(current.startWidth + event.clientX - current.startX)))
            if (next === current.width) return
            current.width = next
            onResize(next)
         }}
         onPointerUp={() => end(true)}
         onPointerCancel={() => end(false)}
         onLostPointerCapture={() => end(false)}
         onDoubleClick={() => {
            const px = onFit()
            setFitted(current => ({ px, serial: (current?.serial ?? 0) + 1 }))
         }}
      >
         {guideHeight !== null && <span className="sample-grid-guide" style={{ height: guideHeight }} />}
         {fitted !== null && <span key={fitted.serial} className="sample-grid-handle-flash" />}
         {readout !== null && <span className="sample-grid-readout">{readout}</span>}
      </div>
   )
}
