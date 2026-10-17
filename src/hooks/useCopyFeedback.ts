// -- React Imports --
import { useEffect, useRef, useState } from 'react'

/** How long a copy button reads Copied before it turns back. */
const COPIED_FEEDBACK_MS = 1500

/** Writes text to the clipboard and says so for a moment. `text` is read on click so it is current. A refused
 *  clipboard leaves `copied` as it was. */
export function useCopyFeedback(text: () => string, failure: string): { copied: boolean; copy: () => void } {
   const [copied, setCopied] = useState(false)
   const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

   useEffect(() => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current)
   }, [])

   function copy(): void {
      if (navigator.clipboard === undefined) {
         console.error(`No clipboard to copy ${failure} to`)
         return
      }
      void navigator.clipboard.writeText(text()).then(() => {
         if (timerRef.current !== null) clearTimeout(timerRef.current)
         setCopied(true)
         timerRef.current = setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS)
      }, (reason: unknown) => {
         console.error(`Could not copy ${failure}`, reason)
      })
   }

   return { copied, copy }
}
