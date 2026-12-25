/*
 * What the New document dialog composes and hands to the app: a Documint document (Blank or a template, with the
 * accent, theme and page format on top) or a Typst document (Blank on a page, or a template, possibly moved to
 * another page with its margins scaled).
 */

// -- Lib Imports --
import { DEFAULT_DOC_ACCENT } from './documentTemplate'

// -- Type Imports --
import type { DocumentTemplate } from './documentTemplate'
import type { DocFormat } from './format'
import type { PageShape } from './typst/paperCatalog'
import type { SchemaVersion } from './typst/schemas/schemaVersion'
import type { TypstTemplate } from './typst/templateLibrary/typstTemplate'

/** The chrome a new Documint document wears, on top of Blank or its template. */
export interface DocumintChrome {
   accent: string
   theme:  'light' | 'dark'
   format: DocFormat | undefined
}

/** The Documint side of the dialog: the entry picked on the left (a template id, or Blank) and its chrome. */
export interface DocumintChoice {
   selectedId: string
   chrome:     DocumintChrome
}

export type NewDocumentRequest =
   | {
        kind:     'documint'
        template: DocumentTemplate | null
        chrome:   DocumintChrome
     }
   | {
        kind:          'typst'
        template:      TypstTemplate | null
        page:          PageShape
        /** A template's margins scaled to `page` when it is not the template's own. */
        scaleMargins:  boolean
        /** The saved version of a schema the document starts with, never beside a template with fields of its own. */
        schema?:       SchemaVersion
     }

export const DOCUMINT_BLANK_ID = 'blank'

/** An entry's choice: its template's own chrome, or the blank defaults. */
export function documintChoiceFor(template: DocumentTemplate | null): DocumintChoice {
   if (!template) return { selectedId: DOCUMINT_BLANK_ID, chrome: { accent: DEFAULT_DOC_ACCENT, theme: 'light', format: undefined } }
   return { selectedId: template.id, chrome: { accent: template.docAccent, theme: template.docTheme, format: template.format } }
}
