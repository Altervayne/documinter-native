// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'

// -- Lib Imports --
import { barNeededPx, lastBarLevel, nextBarLevel, type BarItem } from '../lib/typst/canvasBarGiveWay'

/**
 * Measures the Typst canvas bar and returns the give-way level it must draw at (see lib/typst/canvasBarGiveWay),
 * the way the band's row one does. The left and right groups are shrink-0, so their measured widths are the real
 * content widths. The width needed at each level is cached when the bar is drawn at it, so the bar steps back up
 * only once the level above is known to fit (no oscillation). Measured before paint, so the bar never flashes an
 * overlap. `resetKey` (anything that changes a label or adds or drops a control: the language, the mode, the
 * document, the sample shown) clears the cache and starts again from the full form, since the cached widths no
 * longer describe the content. It is the measuring that decides, never a pixel constant.
 */
export function useCanvasBarGiveWay(resetKey: string, present: readonly BarItem[]) {
   const [level, setLevel] = useState(0)
   // Only the setter is used: a resize bumps it purely to trigger the measuring layout effect.
   const [, setSizeTick] = useState(0)
   const barRef     = useRef<HTMLDivElement>(null)
   const leftRef    = useRef<HTMLDivElement>(null)
   const rightRef   = useRef<HTMLDivElement>(null)
   const widthsRef  = useRef<(number | undefined)[]>([])
   const prevKeyRef = useRef(resetKey)

   useEffect(() => {
      const bar = barRef.current
      if (!bar) return
      const observer = new ResizeObserver(() => setSizeTick(tick => tick + 1))
      observer.observe(bar)
      return () => observer.disconnect()
   }, [])

   // Measured every commit (no deps), so it converges: each setLevel re-measures until the level settles, and a
   // same-value setLevel bails without a re-render. A bar with no width (not laid out) keeps the full form.
   const measure = useEffectEvent(() => {
      const bar = barRef.current, left = leftRef.current, right = rightRef.current
      if (!bar || !left || !right) return
      const available = bar.clientWidth
      const contentChanged = resetKey !== prevKeyRef.current
      prevKeyRef.current = resetKey
      if (contentChanged) {
         widthsRef.current = []
         if (level !== 0) { setLevel(0); return }
      }
      if (available <= 0) return
      widthsRef.current[level] = barNeededPx(left.offsetWidth, right.offsetWidth)
      setLevel(nextBarLevel(level, available, widthsRef.current, lastBarLevel(present)))
   })
   useLayoutEffect(() => { measure() })

   return { level, barRef, leftRef, rightRef }
}
