// -- React Imports --
import { useEffect, useState } from 'react'

/** `value` once it has stayed the same for `delayMs`: a page asks its image at a new density only after a zoom or a
 *  resize has come to rest, not at every level it passes through. The first value above zero is taken at once, so
 *  a page's first image never waits. */
export function useSettledNumber(value: number, delayMs: number): number {
   const [settled, setSettled] = useState(value)

   const isFirst = settled <= 0 && value > 0
   if (isFirst) setSettled(value)

   useEffect(() => {
      if (value === settled) return
      const timer = setTimeout(() => setSettled(value), delayMs)
      return () => clearTimeout(timer)
   }, [value, settled, delayMs])

   return isFirst ? value : settled
}
