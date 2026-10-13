/*
 * The app's document-level keyboard shortcuts, in one listener:
 *   Ctrl+N          the New document dialog
 *   Ctrl+O          the Binder view
 *   Ctrl+S          save the active document
 *   Ctrl+E          the Export dialog
 *   Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y   undo and redo
 *   Ctrl+Shift+D / K / T / E       the workspace panes
 *   Ctrl+= / Ctrl++, Ctrl+-, Ctrl+0, Ctrl+1   the page zoom of a Typst document (in, out, fit width, actual size)
 *   Ctrl+R          the rulers of a Typst page; taken even with no page shown, since the webview would reload
 *   Ctrl+;          the guides of a Typst page
 *   Ctrl+D          kept from the webview while a Typst page is shown; the page duplicates its selected node
 * With no document open the document shortcuts do nothing, and a bound key never reaches the webview's own
 * handling (a browser save or a new window). Ctrl+N and Ctrl+O wait while a dialog is open.
 */

// -- React Imports --
import { useEffect, useEffectEvent } from 'react'

// -- Type Imports --
import type { DocumentKind, PaneId } from '../types'
import type { ZoomCommand } from '../lib/typst/canvasZoom'

// -- Utils Imports --
import { zoomShortcutOf } from '../lib/typst/canvasZoom'

export interface AppShortcutActions {
   hasDocument: boolean
   /** The Binder view replaces the document: saving, exporting and undo stand down. */
   binderOpen:  boolean
   /** The kind whose panes Ctrl+Shift+T toggles: the preview of a Documint document, the source of a Typst one. */
   kind:        DocumentKind
   togglePane:  (paneId: PaneId) => void
   undo:        () => void
   redo:        () => void
   save:        () => void
   openExport:  () => void
   newDocument: () => void
   openBinder:  () => void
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
      const { hasDocument, binderOpen } = actions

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
            if (hasDocument) actions.togglePane(pane)
            return
         }
         if (key === 'z' && !binderOpen && !isEditable(document.activeElement)) {
            event.preventDefault()
            if (hasDocument) actions.redo()
         }
         return
      }

      if (key === 'n' || key === 'o') {
         event.preventDefault()
         if (isDialogOpen()) return
         if (key === 'n') actions.newDocument()
         else actions.openBinder()
         return
      }
      if (binderOpen) return
      if (key === 's') {
         event.preventDefault()
         if (hasDocument) saveAfterBlur(actions.save)
      } else if (key === 'e') {
         event.preventDefault()
         if (hasDocument) actions.openExport()
      } else if ((key === 'z' || key === 'y') && !isEditable(document.activeElement)) {
         event.preventDefault()
         if (!hasDocument) return
         if (key === 'y') actions.redo()
         else actions.undo()
      }
   })

   useEffect(() => {
      function listener(event: KeyboardEvent): void { handleKeyDown(event) }
      document.addEventListener('keydown', listener)
      return () => document.removeEventListener('keydown', listener)
   }, [])
}
