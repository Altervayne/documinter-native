/*
 * Which workspace panes a document kind offers. A Documint document is edited in its editor, with the
 * Markdown source and the Typst preview of its promotion beside it; a Typst document is edited on its page,
 * with its generated Typst source beside it on demand, since the Documint editor and Markdown source cannot hold
 * a page master or a grid.
 */

// -- Type Imports --
import type { DocumentKind, PaneId } from '../types'

const DOCUMINT_PANES: readonly PaneId[] = ['wysiwyg', 'markdown', 'typst']
const TYPST_PANES: readonly PaneId[] = ['typst-canvas', 'typst-source']

export function panesForKind(kind: DocumentKind): readonly PaneId[] {
   return kind === 'typst' ? TYPST_PANES : DOCUMINT_PANES
}
