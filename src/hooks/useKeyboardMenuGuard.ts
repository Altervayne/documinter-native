// -- React Imports --
import { useEffect, useState } from 'react'

// -- Utils Imports --
import { createKeyboardMenuGuard, isMenuKeyRelease } from '../lib/keyboardMenuGuard'

/** A surface that opens its own menu on Shift+F10 or the Menu key calls the returned `arm` on that keydown; the one
 *  `contextmenu` event the webview then raises for the keys is taken on the window, in the capture phase, before any
 *  right-click handler sees it, so no second menu opens at the focused element's corner. */
export function useKeyboardMenuGuard(): () => void {
   const [guard] = useState(createKeyboardMenuGuard)

   useEffect(() => {
      function onKeyUp(event: KeyboardEvent): void {
         if (isMenuKeyRelease(event)) guard.release(performance.now())
      }
      function onContextMenu(event: MouseEvent): void {
         if (!guard.takes(performance.now())) return
         event.preventDefault()
         event.stopPropagation()
      }
      window.addEventListener('keyup', onKeyUp, true)
      window.addEventListener('contextmenu', onContextMenu, true)
      return () => {
         window.removeEventListener('keyup', onKeyUp, true)
         window.removeEventListener('contextmenu', onContextMenu, true)
      }
   }, [guard])

   return () => guard.arm(performance.now())
}
