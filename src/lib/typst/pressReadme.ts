/*
 * The README.md of the Folder export of a document filled from data: what a developer who only receives the
 * folder needs to run it. The document title, the two compile commands (with the sample data, with their own),
 * the data conventions, then a table of the fields. Plain Markdown in English, the developer's language of
 * code, and it names nothing but the document and Typst.
 */

// -- Utils Imports --
import { isTypstNewline } from './markupEscape'
import { effectiveFormat, plainItemType } from './model/pressFields'
import { resolveFields } from './model/pressData'

// -- Type Imports --
import type { ResolvedField } from './model/pressData'
import type { PressLayer } from './model/types'

export const README_FILE_NAME = 'README.md'

const CONVENTIONS = [
   'Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by',
   'the sender. A missing optional value prints nothing, and so does a value of the wrong type.',
]

/** Text on one line with the table's column bar escaped, so it stays one cell. */
function cell(text: string): string {
   return Array.from(text, character => (isTypstNewline(character) ? ' ' : character)).join('').replaceAll('|', '\\|').trim()
}

function fieldRows(fields: readonly ResolvedField[]): string[] {
   return fields.flatMap(resolved => {
      const { field } = resolved
      const format = effectiveFormat(field)
      const shown = format === 'money' ? `money (${field.currency ?? 'EUR'})` : format ?? ''
      const itemType = plainItemType(field)
      const type = itemType === null ? field.type : `array of ${itemType}`
      const row = `| \`${resolved.path}\` | ${type} | ${shown} | ${resolved.required ? 'yes' : 'no'} | ${cell(field.note ?? '')} |`
      return [row, ...fieldRows(resolved.fields ?? [])]
   })
}

/** The README of the folder: `sourceName` is the .typ's file name, `fontFolder` the folder of shipped fonts or
 *  null when none travel, `schemaName` the schema's file name. */
export function pressReadme(press: PressLayer, title: string, sourceName: string, fontFolder: string | null, schemaName: string): string {
   const fonts = fontFolder === null ? '' : ` --font-path ${fontFolder}`
   const lines = [
      `# ${cell(title) || sourceName}`,
      '',
      'Compile with the sample data (data.json):',
      '',
      `    typst compile${fonts} ${sourceName}`,
      '',
      'Compile with your own data (a path relative to the .typ file):',
      '',
      `    typst compile${fonts} --input data=your.json ${sourceName}`,
      '',
      ...CONVENTIONS,
      '',
      `The data is described in ${schemaName} (JSON Schema); samples/ holds example files.`,
      '',
      '## Fields',
      '',
      '| Path | Type | Format | Required | Note |',
      '|---|---|---|---|---|',
      ...fieldRows(resolveFields(press)),
   ]
   return `${lines.join('\n')}\n`
}
