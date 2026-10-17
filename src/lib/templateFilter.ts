/*
 * What the Templates page shows: the library narrowed by the strip's search (a case-insensitive match on the name
 * as the card writes it) and by its kind switch. Pure, so the page and its test share one rule.
 */

// -- Type Imports --
import type { DocumentKind } from '../types'
import type { T } from './i18n'
import type { LibraryTemplate } from './libraryTemplate'
import { isTypstTemplate } from './libraryTemplate'

/** The strip's kind switch: every template, or only one document type's. */
export type TemplateKindFilter = 'all' | DocumentKind

/** The kind of document a template makes. */
export function templateKind(template: LibraryTemplate): DocumentKind {
   return isTypstTemplate(template) ? 'typst' : 'documint'
}

/** The templates that match the search text and the kind switch, in their order. `nameOf` is the name as shown (a
 *  built-in's name is translated). An empty search matches every name. */
export function filterTemplates<Template extends LibraryTemplate>(
   templates: readonly Template[],
   query: string,
   kind: TemplateKindFilter,
   nameOf: (template: Template) => string,
): Template[] {
   const needle = query.trim().toLowerCase()
   return templates.filter(template =>
      (kind === 'all' || templateKind(template) === kind) &&
      (needle === '' || nameOf(template).toLowerCase().includes(needle)),
   )
}

/** The name a template is listed under: the built-in default layout is named in the app language. */
export function templateDisplayName(template: LibraryTemplate, t: T): string {
   return !isTypstTemplate(template) && template.builtIn && template.id === 'builtin-default' ? t.templateBuiltinDefault : template.name
}
