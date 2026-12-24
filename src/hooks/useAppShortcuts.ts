/*
 * The app's document-level keyboard shortcuts, in one listener:
 *   Ctrl+N          the New document dialog
 *   Ctrl+O          the Binder section of the Main menu, and back
 *   Ctrl+,          the Settings section of the Main menu, and back
 *   Esc             back to the documents from the Main menu, once nothing nearer is open
 *   Ctrl+S          save the active document
 *   Ctrl+E          the Export dialog
 *   Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y   undo and redo, outside a text field, and from the Typst page's text input; on the
 *                   Main menu, those of the section that has a history of its own (the open schema)
 *   Ctrl+Shift+O    the Binder switcher: the one on the Main menu's rail answers itself; from the workspace this
 *                   goes to Home and has the switcher open (native only)
 *   Ctrl+Shift+D / K / T / E       the workspace panes
 *   Ctrl+= / Ctrl++, Ctrl+-, Ctrl+0, Ctrl+1   the page zoom of a Typst document (in, out, fit width, actual size)
 *   Ctrl+R          the rulers of a Typst page; taken even with no page shown, since the webview would reload
 *   Ctrl+;          the guides of a Typst page
 *   Ctrl+D          kept from the webview while a Typst page is shown; the page duplicates its selected node
 * With no document open, or on the Main menu, the document shortcuts do nothing, and a bound key never reaches the
 * webview's own handling (a browser save or a new window). Ctrl+N, Ctrl+O and Ctrl+, wait while a dialog is open.
 */

// -- React Imports --
import { useEffect, useEffectEvent } from 'react'

// -- Type Imports --
import type { DocumentKind, PaneId } from '../types'
import type { ZoomCommand } from '../lib/typst/canvasZoom'

// -- Utils Imports --
import { isPageTextInput } from '../lib/typst/canvasShortcuts'
import { zoomShortcutOf } from '../lib/typst/canvasZoom'

export interface AppShortcutActions {
   hasDocument: boolean
   /** The Main menu replaces the documents: saving, exporting, undo and the panes stand down. */
   mainMenuShown: boolean
   /** The kind whose panes Ctrl+Shift+T toggles: the preview of a Documint document, the source of a Typst one. */
   kind:        DocumentKind
   togglePane:  (paneId: PaneId) => void
   undo:        () => void
   redo:        () => void
   /** Undo and redo while the Main menu shows; null or absent in a section without a history. */
   sectionHistory?: { undo: () => void; redo: () => void } | null
   save:        () => void
   openExport:  () => void
   newDocument: () => void
   toggleBinder:   () => void
   toggleSettings: () => void
   /** Esc on the Main menu: back to the documents, or out of what the section has open. Null while the workspace
    *  shows or nothing is open to go back to. */
   leaveMainMenu?: (() => void) | null
   /** Ctrl+Shift+O on the workspace: shows the Binder switcher, which only stands on the Main menu's rail. Null or
    *  absent off native, where there is no switcher. */
   openBinderSwitcher?: (() => void) | null
   /** Runs a page zoom; null or absent while no Typst page is shown, which leaves the zoom keys alone. */
   zoom?:       ((command: ZoomCommand) => void) | null
   /** Shows or hides the rulers; null or absent while no Typst page is shown. */
   toggleRulers?: (() => void) | null
   /** Shows or hides the guides; null or absent while no Typst page is shown. */
   toggleGuides?: (() => void) | null
   /** A Typst page is shown: Ctrl+D is its Duplicate, taken on the page, and never reaches the webview. */
   takesDuplicateKey?: boolean
}

function isEditable(element: Element | null): boolean {
   if (element === null) return false
   if ((element as HTMLElement).isContentEditable) return true
   const tag = element.tagName
   return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/** Whether the undo keys belong to the focused element's own history: a text field's, never the Typst page's text
 *  input, whose text is the document's. */
function hasOwnHistory(element: Element | null): boolean {
   return isEditable(element) && !isPageTextInput(element)
}

/** Ctrl+R: the R the layout types, or the key in R's place on a layout without Latin letters. */
function isRulersKey(event: KeyboardEvent, key: string): boolean {
   return key === 'r' || (!/^[a-z]$/.test(key) && event.code === 'KeyR')
}

/** Ctrl+D: the D the layout types, or the key in D's place on a layout without Latin letters. */
function isDuplicateKey(event: KeyboardEvent, key: string): boolean {
   return key === 'd' || (!/^[a-z]$/.test(key) && event.code === 'KeyD')
}

/** Ctrl+;: the semicolon the layout types, with Shift where it is shifted (German, Spanish), or the key in its US
 *  place where that key types a letter outside ASCII (the German o umlaut, the Cyrillic zhe). */
function isGuidesKey(event: KeyboardEvent, key: string): boolean {
   return key === ';' || (event.code === 'Semicolon' && !event.shiftKey && !/^[ -~]$/.test(key))
}

function isDialogOpen(): boolean {
   return document.querySelector('[aria-modal="true"]') !== null
}

// Everything an Esc closes before it leaves the Main menu: a modal, a menu or list that is open, a menu trigger
// whose menu is out, a floating window.
const NEARER_LAYER_SELECTOR = [
   '[aria-modal="true"]', '[role="dialog"]', '[role="menu"]', '[role="listbox"]',
   '[aria-haspopup][aria-expanded="true"]', '.paw-window',
].join(', ')

/** Whether an Esc belongs to something nearer than the Main menu: an open layer, or a focused field that still
 *  holds text to clear (a search box clears first, a second Esc leaves). Read before any handler runs, since the
 *  handler that closes the layer can take it off the page before the Esc reaches the window. */
function isNearerEscapeTarget(): boolean {
   if (document.querySelector(NEARER_LAYER_SELECTOR) !== null) return true
   const active = document.activeElement
   if (active === null || !isEditable(active)) return false
   if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return active.value !== ''
   return (active.textContent ?? '') !== ''
}

/** A block or the title commits only on blur, so a focused field is blurred first and the save runs on the next
 *  tick, once that write has landed. */
function saveAfterBlur(save: () => void): void {
   const active = document.activeElement as HTMLElement | null
   if (active !== null && (active.isContentEditable || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      active.blur()
      setTimeout(save, 0)
      return
   }
   save()
}

export function useAppShortcuts(actions: AppShortcutActions): void {
   const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()
      // A document is on screen: the document shortcuts act. Otherwise they only keep the key from the webview.
      const documentShown = actions.hasDocument && !actions.mainMenuShown
      const history = actions.mainMenuShown ? actions.sectionHistory ?? null : documentShown ? actions : null

      // Before the Shift branch: Ctrl++ is Ctrl+Shift+= on many keyboards, and an AZERTY digit is typed with Shift.
      const zoomCommand = actions.zoom ? zoomShortcutOf(event) : null
      if (zoomCommand !== null) {
         event.preventDefault()
         actions.zoom?.(zoomCommand)
         return
      }

      if (!event.shiftKey && isRulersKey(event, key)) {
         event.preventDefault()
         actions.toggleRulers?.()
         return
      }

      if (isGuidesKey(event, key)) {
         event.preventDefault()
         actions.toggleGuides?.()
         return
      }

      if (!event.shiftKey && actions.takesDuplicateKey === true && isDuplicateKey(event, key)) {
         event.preventDefault()
         return
      }

      if (event.shiftKey) {
         const pane: PaneId | null = key === 'd' ? 'wysiwyg'
            : key === 'k' ? 'markdown'
            : key === 't' ? (actions.kind === 'typst' ? 'typst-source' : 'typst')
            : key === 'e' ? 'typst-canvas'
            : null
         if (pane !== null) {
            event.preventDefault()
            if (documentShown) actions.togglePane(pane)
            return
         }
         if (key === 'o') {
            // On the Main menu the rail's switcher answers this key itself.
            const openSwitcher = actions.openBinderSwitcher
            if (openSwitcher != null && !actions.mainMenuShown) {
               event.preventDefault()
               if (!isDialogOpen()) openSwitcher()
            }
            return
         }
         if (key === 'z' && !hasOwnHistory(document.activeElement)) {
            event.preventDefault()
            history?.redo()
         }
         return
      }

      if (key === 'n' || key === 'o' || key === ',') {
         event.preventDefault()
         if (isDialogOpen()) return
         if (key === 'n') actions.newDocument()
         else if (key === 'o') actions.toggleBinder()
         else actions.toggleSettings()
         return
      }
      if (key === 's') {
         event.preventDefault()
         if (documentShown) saveAfterBlur(actions.save)
      } else if (key === 'e') {
         event.preventDefault()
         if (documentShown) actions.openExport()
      } else if ((key === 'z' || key === 'y') && !hasOwnHistory(document.activeElement)) {
         event.preventDefault()
         if (key === 'y') history?.redo()
         else history?.undo()
      }
   })

   const handleEscape = useEffectEvent((event: KeyboardEvent, nearerTarget: boolean) => {
      if (event.key !== 'Escape' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing) return
      if (event.defaultPrevented || nearerTarget) return
      const leave = actions.leaveMainMenu
      if (leave === null || leave === undefined) return
      event.preventDefault()
      leave()
   })

   useEffect(() => {
      function listener(event: KeyboardEvent): void { handleKeyDown(event) }
      // Esc is judged twice: what is open is read in the capture phase, before any handler can close it, and the
      // way back runs in the bubble phase, after every nearer handler has had its turn.
      let nearerTarget = false
      function captureEscape(event: KeyboardEvent): void {
         if (event.key === 'Escape') nearerTarget = isNearerEscapeTarget()
      }
      function bubbleEscape(event: KeyboardEvent): void {
         if (event.key !== 'Escape') return
         handleEscape(event, nearerTarget)
         nearerTarget = false
      }
      document.addEventListener('keydown', listener)
      window.addEventListener('keydown', captureEscape, true)
      window.addEventListener('keydown', bubbleEscape)
      return () => {
         document.removeEventListener('keydown', listener)
         window.removeEventListener('keydown', captureEscape, true)
         window.removeEventListener('keydown', bubbleEscape)
      }
   }, [])
}
