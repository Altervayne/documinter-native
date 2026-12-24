/*
 * The context an app failure is reported with: a closed bag of typed facts about where it happened. The
 * closed shape is the privacy control: no key can hold document text, data, Typst source or images, and
 * `sanitizeErrorContext` copies only the known keys with their expected types, so a caller that widens the
 * type still cannot smuggle a field through. A document title may appear; the writer sees it before copying.
 */

// -- Type Imports --
import type { PanelId } from '../dockLayout'
import type { DocumentKind, PaneId } from '../../types'

// ####################
// # TYPES            #
// ####################

/** The part of the app a failure surfaced in. */
export type ErrorSurface =
   | 'app'
   | 'header'
   | 'tab-strip'
   | 'binder'
   | 'main-menu'
   | 'welcome'
   | 'workspace-pane'
   | 'dock-panel'
   | 'block-window'
   | 'panel-window'
   | 'dialog'
   | 'export-dialog'
   | 'typst-press'
   | 'toast'

/** The format an export or a file transfer was writing or reading. */
export type ErrorTarget = 'pdf' | 'html' | 'markdown' | 'mint' | 'typ' | 'folder' | 'tin' | 'template' | 'schema' | 'json' | 'png'

/** What started the failed operation. */
export type ErrorTrigger = 'autosave' | 'manual' | 'shortcut' | 'menu' | 'drop' | 'launch' | 'startup' | 'retry'

/** Facts about where a failure happened. Every key is optional; none can carry document content. */
export interface ErrorContext {
   documentKind?:  DocumentKind
   /** The opaque document id (a uuid), never a path or a title. */
   documentId?:    string
   documentTitle?: string
   pageCount?:     number
   blockCount?:    number
   dataDriven?:    boolean
   surface?:       ErrorSurface
   paneId?:        PaneId
   panelId?:       PanelId
   target?:        ErrorTarget
   /** A file extension such as `.mint` or `pdf`. */
   fileExtension?: string
   trigger?:       ErrorTrigger
   tabCount?:      number
   /** From the app shell: the Main menu was showing instead of the workspace. The name predates the Main menu and the
    *  log keeps it; the Binder's own reconcile and watch reports set it too. */
   binderOpen?:    boolean
}

const MAX_TITLE_LENGTH = 200

const SURFACES: readonly ErrorSurface[] = [
   'app', 'header', 'tab-strip', 'binder', 'main-menu', 'welcome', 'workspace-pane', 'dock-panel', 'block-window',
   'panel-window', 'dialog', 'export-dialog', 'typst-press', 'toast',
]
const TARGETS: readonly ErrorTarget[] = ['pdf', 'html', 'markdown', 'mint', 'typ', 'folder', 'tin', 'template', 'schema', 'json', 'png']
const TRIGGERS: readonly ErrorTrigger[] = ['autosave', 'manual', 'shortcut', 'menu', 'drop', 'launch', 'startup', 'retry']
const DOCUMENT_KINDS: readonly DocumentKind[] = ['documint', 'typst']
const PANE_IDS: readonly PaneId[] = ['wysiwyg', 'markdown', 'typst', 'typst-canvas', 'typst-source']
const PANEL_IDS: readonly PanelId[] = [
   'structure', 'pages', 'anchors', 'pagesetup', 'presentation', 'documentnav', 'templates', 'blocks', 'block',
   'outline', 'data', 'conditionals', 'styles',
]

const DOCUMENT_ID_PATTERN = /^[0-9a-z-]{1,64}$/i
const FILE_EXTENSION_PATTERN = /^\.?[0-9a-z]{1,12}$/i

// ####################
// # SANITIZE         #
// ####################

function pick<Value extends string>(allowed: readonly Value[], value: unknown): Value | undefined {
   return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value as Value : undefined
}

function count(value: unknown): number | undefined {
   return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined
}

function flag(value: unknown): boolean | undefined {
   return typeof value === 'boolean' ? value : undefined
}

function matching(pattern: RegExp, value: unknown): string | undefined {
   return typeof value === 'string' && pattern.test(value) ? value : undefined
}

function title(value: unknown): string | undefined {
   if (typeof value !== 'string') return undefined
   const singleLine = value.replace(/\s+/g, ' ').trim()
   if (singleLine === '') return undefined
   return singleLine.length > MAX_TITLE_LENGTH ? `${singleLine.slice(0, MAX_TITLE_LENGTH)}...` : singleLine
}

/** A copy of `context` holding only the known keys whose values have the expected type and shape. Unknown
 *  keys and malformed values are dropped, never coerced. */
export function sanitizeErrorContext(context: unknown): ErrorContext {
   if (typeof context !== 'object' || context === null) return {}
   const source = context as Record<string, unknown>
   const candidate: ErrorContext = {
      documentKind:  pick(DOCUMENT_KINDS, source.documentKind),
      documentId:    matching(DOCUMENT_ID_PATTERN, source.documentId),
      documentTitle: title(source.documentTitle),
      pageCount:     count(source.pageCount),
      blockCount:    count(source.blockCount),
      dataDriven:    flag(source.dataDriven),
      surface:       pick(SURFACES, source.surface),
      paneId:        pick(PANE_IDS, source.paneId),
      panelId:       pick(PANEL_IDS, source.panelId),
      target:        pick(TARGETS, source.target),
      fileExtension: matching(FILE_EXTENSION_PATTERN, source.fileExtension),
      trigger:       pick(TRIGGERS, source.trigger),
      tabCount:      count(source.tabCount),
      binderOpen:    flag(source.binderOpen),
   }
   const sanitized: Record<string, unknown> = {}
   for (const [key, value] of Object.entries(candidate)) {
      if (value !== undefined) sanitized[key] = value
   }
   return sanitized as ErrorContext
}

/** The extension of a file name (`.mint`), for the `fileExtension` of a context; none without one. */
export function fileExtensionOf(fileName: string): string | undefined {
   const dot = fileName.lastIndexOf('.')
   return dot <= 0 ? undefined : fileName.slice(dot).toLowerCase()
}
