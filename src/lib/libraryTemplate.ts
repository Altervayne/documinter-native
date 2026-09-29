/*
 * The one template library holds both document types: a Documint template (chrome only, no `kind`, so its files
 * stay as they always were) and a Typst template (`kind: 'typst'`). Every store, file and Tin path carries this
 * union; each surface lists the type of the document it serves.
 */

// -- Lib Imports --
import { captureTemplate } from './documentTemplate'

// -- Type Imports --
import type { DocumentTemplate, TemplateChrome } from './documentTemplate'
import type { TypstTemplate, TypstTemplateBody } from './typst/templateLibrary/typstTemplate'

export type LibraryTemplate = DocumentTemplate | TypstTemplate

/** A template as a file or a Tin brings it in: its name and its content, before it has an id of its own here. */
export type ImportedTemplate =
   | ({ name: string } & TemplateChrome)
   | ({ name: string; kind: 'typst' } & TypstTemplateBody)

type TypstLike = TypstTemplate | Extract<ImportedTemplate, { kind: 'typst' }>

export function isTypstTemplate(template: LibraryTemplate): template is TypstTemplate {
   return 'kind' in template && template.kind === 'typst'
}

export function isDocumintTemplate(template: LibraryTemplate): template is DocumentTemplate {
   return !isTypstTemplate(template)
}

function isTypstLike(template: LibraryTemplate | ImportedTemplate): template is TypstLike {
   return 'kind' in template && template.kind === 'typst'
}

/** A stored copy of an imported template under a fresh id, created and updated `now`: an import never overwrites a
 *  template that shares its id. */
export function freshTemplateCopy(template: LibraryTemplate | ImportedTemplate, id: string, now: number): LibraryTemplate {
   if (isTypstLike(template)) {
      return {
         kind:       'typst',
         id,
         name:       template.name,
         createdAt:  now,
         updatedAt:  now,
         startsWith: template.startsWith,
         docTheme:   template.docTheme,
         docAccent:  template.docAccent,
         typst:      structuredClone(template.typst),
         ...(template.thumbnail !== undefined ? { thumbnail: template.thumbnail } : {}),
      }
   }
   return captureTemplate(template.name, template, id, now)
}
