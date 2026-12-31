/*
 * Whether anything was typed or changed since the app started. An automatic install restarts the app by itself only
 * while nothing was: after that, the update is offered like any other.
 */

let hasWorked = false

/** Notes a change made to a document. */
export function noteWork(): void {
   hasWorked = true
}

/** Typing counts before it reaches the document: a block commits its text when it is left. */
export function watchForTyping(): () => void {
   window.addEventListener('beforeinput', noteWork, { capture: true })
   return () => window.removeEventListener('beforeinput', noteWork, { capture: true })
}

/** An open dialog counts too: a countdown over it would take its answer away. */
export function isWorking(): boolean {
   return hasWorked || document.querySelector('[aria-modal="true"]') !== null
}

/** For tests. */
export function resetWork(): void {
   hasWorked = false
}
