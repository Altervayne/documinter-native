/*
 * Keeps the writer from editing while the app is about to end: what is typed after the last save would be lost.
 */

const EDITING_EVENTS = ['keydown', 'beforeinput', 'paste', 'cut', 'drop'] as const

function refuse(event: Event): void {
   // The window can still be closed.
   if (event instanceof KeyboardEvent && event.altKey && event.key === 'F4') return
   event.preventDefault()
   event.stopImmediatePropagation()
}

/** The page takes no input until the returned function runs. */
export function holdInput(): () => void {
   document.body.inert = true
   for (const type of EDITING_EVENTS) window.addEventListener(type, refuse, { capture: true })
   return () => {
      document.body.inert = false
      for (const type of EDITING_EVENTS) window.removeEventListener(type, refuse, { capture: true })
   }
}
