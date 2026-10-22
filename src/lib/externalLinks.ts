/*
 * The app-wide link guard. The webview is the whole app, so any navigation of it (a clicked link, a script's
 * window.open, a form submit) would replace the Documinter UI with the target page and leave no way back.
 * One guard, installed once at startup, settles every link before the webview can act on it: an external URL
 * goes to the system's default application (browser or mail client), an in-document `#anchor` is left to its
 * own handler, and everything else is stopped where it stands.
 */

import { openUrl } from '@tauri-apps/plugin-opener'
import { reportError } from './errors'
import { isTauri } from './platform'
import { translations } from './i18n'

// ####################
// # CLASSIFICATION   #
// ####################

/** The schemes handed to the system. Matches what the opener capability allows. */
const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:'])

const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink'

/** The URL to hand to the system, or null for an href that is not an absolute external URL. A relative path,
 *  a protocol-relative `//host`, `file:`, `javascript:`, `data:` and `blob:` all come back null. */
export function externalUrlOf(href: string): string | null {
   let parsed: URL
   try {
      parsed = new URL(href.trim())
   } catch {
      return null
   }
   return EXTERNAL_PROTOCOLS.has(parsed.protocol) ? parsed.href : null
}

// ####################
// # OPENING          #
// ####################

/** The browser's own window.open, kept before the guard replaces it so the non-Tauri fallback can still use it. */
let nativeWindowOpen: typeof window.open | null = null

function failureText(): string {
   let language: 'en' | 'fr' = 'en'
   try {
      if (localStorage.getItem('documinter-lang') === 'fr') language = 'fr'
   } catch { /* storage refused: the message stays English */ }
   return translations[language].linkOpenFailed
}

/** Opens `url` in the system's default application. Outside the Tauri shell (the tests, a browser build) it
 *  opens a new tab with no opener. A failure is reported, never thrown. */
export async function openExternalUrl(url: string): Promise<void> {
   if (!isTauri()) {
      const open = nativeWindowOpen ?? window.open
      open.call(window, url, '_blank', 'noopener')
      return
   }
   try {
      await openUrl(url)
   } catch (error) {
      reportError('link.open', error, undefined, { shown: failureText() })
   }
}

// ####################
// # THE GUARD        #
// ####################

/** An anchor's href, read from the plain attribute or, on an SVG link, the xlink one. Null when it has none. */
function hrefOf(anchor: Element): string | null {
   return anchor.getAttribute('href') ?? anchor.getAttributeNS(XLINK_NAMESPACE, 'href')
}

function handleLinkEvent(event: MouseEvent): void {
   if (!(event.target instanceof Element)) return
   const anchor = event.target.closest('a')
   if (anchor === null) return
   const href = hrefOf(anchor)
   // No href: the link goes nowhere. A download anchor (the web file-save path) is a file write, not a navigation.
   if (href === null || anchor.hasAttribute('download')) return
   // An in-document anchor keeps its own behavior: the editor's link panel, the scroll-to-handle jumps.
   if (href.trim().startsWith('#')) return

   // Whatever happens next, the webview itself never follows the link.
   event.preventDefault()

   const url = externalUrlOf(href)
   if (url === null) return

   // In an editable text a plain click places the caret or opens the link panel; Ctrl or Cmd + click follows
   // the link, the convention of every rich editor. A middle click only follows it outside editing.
   const editing = anchor.closest('[contenteditable]:not([contenteditable="false"])') !== null
   if (editing && !(event.type === 'click' && (event.ctrlKey || event.metaKey))) return

   void openExternalUrl(url)
}

function handleClick(event: MouseEvent): void {
   handleLinkEvent(event)
}

function handleAuxClick(event: MouseEvent): void {
   if (event.button === 1) handleLinkEvent(event)
}

// Nothing in the app submits a form natively; this keeps a stray one from reloading the window.
function handleSubmit(event: Event): void {
   event.preventDefault()
}

function guardedWindowOpen(url?: string | URL): null {
   const target = url === undefined ? null : externalUrlOf(String(url))
   if (target !== null) void openExternalUrl(target)
   return null
}

/** Installs the guard once: link clicks and middle clicks (capture phase, so it runs before any handler can
 *  lose the event), form submits and window.open. Returns the function that removes it. */
export function installExternalLinkGuard(): () => void {
   const previousOpen = window.open
   nativeWindowOpen = previousOpen
   window.open = guardedWindowOpen as typeof window.open

   document.addEventListener('click', handleClick, true)
   document.addEventListener('auxclick', handleAuxClick, true)
   document.addEventListener('submit', handleSubmit, true)

   return () => {
      document.removeEventListener('click', handleClick, true)
      document.removeEventListener('auxclick', handleAuxClick, true)
      document.removeEventListener('submit', handleSubmit, true)
      window.open = previousOpen
      nativeWindowOpen = null
   }
}
