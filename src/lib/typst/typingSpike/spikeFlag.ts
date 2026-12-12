/*
 * The developer switch of the typing spike: localStorage `documinter-typing-spike` = '1', read once when the app
 * loads, so a page with it off pays one boolean test. Ctrl+Alt+Shift+T turns it and the perf trace on or off together
 * and reloads, so no console is needed. The compiles carry the leaf table, which the caret on the page reads, unless
 * the spike's `setLeafTableSent(false)` holds it back, to time a compile without geometry.
 */

const STORAGE_KEY = 'documinter-typing-spike'
const PERF_STORAGE_KEY = 'documinter-typst-perf'

function readFlag(): boolean {
   try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1'
   } catch {
      // No storage, no spike.
      return false
   }
}

export const TYPING_SPIKE_ON = readFlag()

let isLeafTableSent = true

/** Whether the next compiles send the leaf table. */
export function sendsLeafTable(): boolean {
   return isLeafTableSent
}

export function setLeafTableSent(sent: boolean): void {
   isLeafTableSent = sent || !TYPING_SPIKE_ON
}

/** Listens for Ctrl+Alt+Shift+T, which turns the spike and the perf trace on or off together and reloads. */
export function installSpikeToggleChord(): void {
   window.addEventListener('keydown', event => {
      if (event.code !== 'KeyT' || !event.ctrlKey || !event.altKey || !event.shiftKey) return
      event.preventDefault()
      event.stopPropagation()
      try {
         if (TYPING_SPIKE_ON) {
            localStorage.removeItem(STORAGE_KEY)
            localStorage.removeItem(PERF_STORAGE_KEY)
         } else {
            localStorage.setItem(STORAGE_KEY, '1')
            localStorage.setItem(PERF_STORAGE_KEY, '1')
         }
      } catch {
         // No storage, no spike.
         return
      }
      window.location.reload()
   }, { capture: true })
}
