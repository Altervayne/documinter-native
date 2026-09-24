// -- React Imports --
import { useEffect, useState } from 'react'

/** The window's device pixel ratio, updated when it changes: a browser zoom, a display scale change, or the
 *  window moving to another screen. A resolution media query matches only the current ratio, so it is
 *  re-created after every change. */
export function useDevicePixelRatio(): number {
   const [ratio, setRatio] = useState(currentRatio)

   useEffect(() => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
      const query = window.matchMedia(`(resolution: ${ratio}dppx)`)
      const handleChange = (): void => setRatio(currentRatio())
      query.addEventListener('change', handleChange)
      return () => query.removeEventListener('change', handleChange)
   }, [ratio])

   return ratio
}

function currentRatio(): number {
   return typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
}
