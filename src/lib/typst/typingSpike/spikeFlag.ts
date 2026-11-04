/*
 * The developer switch of the typing spike: localStorage `documinter-typing-spike` = '1', read once when the app
 * loads, so a page with it off pays one boolean test. Set it in the webview console and reload. While it is on, the
 * compiles carry the leaf table unless `setLeafTableSent(false)` holds it back, to time a compile without geometry.
 */

const STORAGE_KEY = 'documinter-typing-spike'

function readFlag(): boolean {
   try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1'
   } catch {
      // No storage, no spike.
      return false
   }
}

export const TYPING_SPIKE_ON = readFlag()

let isLeafTableSent = TYPING_SPIKE_ON

/** Whether the next compiles send the leaf table. */
export function sendsLeafTable(): boolean {
   return isLeafTableSent
}

export function setLeafTableSent(sent: boolean): void {
   isLeafTableSent = TYPING_SPIKE_ON && sent
}
