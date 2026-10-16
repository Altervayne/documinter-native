/*
 * The README.md of the Folder export of a document filled from data: what a developer who only receives the
 * folder needs to run it. The document title, the two compile commands (with the sample data, with their own),
 * the data conventions, a table of the fields, then for a document with Image fields how their paths are read
 * (and that a path naming no readable image stops the compile), for one with Color fields the forms a color takes, and
 * for one with recursive fields (a tree) how deep the data may go. Plain
 * Markdown in English, the developer's language of code, and it names nothing but the document and Typst.
 */

// -- Utils Imports --
import { isTypstNewline } from './markupEscape'
import { itemPathOf } from './model/dataPath'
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

/** The paths of the fields holding values of `type` (an array of them named with `[]`), in field order. */
function pathsOfType(fields: readonly ResolvedField[], type: 'color' | 'image'): string[] {
   return fields.flatMap(resolved => {
      const own = resolved.field.type === type ? [resolved.path] : plainItemType(resolved.field) === type ? [`${resolved.path}[]`] : []
      return [...own, ...pathsOfType(resolved.fields ?? [], type)]
   })
}

/** The last key of a field path, for an example line ("exhibitors[].logo" gives "logo"). */
function lastKey(path: string): string {
   return path.split(/[.[\]]/).filter(Boolean).pop() ?? path
}

function imagesSection(press: PressLayer, paths: readonly string[], sourceName: string): string[] {
   const key = lastKey(paths[0])
   const example = press.images?.[0]?.path ?? `samples/${key}.png`
   return [
      '## Images',
      '',
      `Image fields (${paths.join(', ')}) hold the path of an image file, relative to this folder (the folder of ${sourceName}), never to the JSON file you pass:`,
      '',
      `    ${JSON.stringify(key)}: ${JSON.stringify(example)}`,
      '',
      'PNG, JPEG, GIF, WebP and SVG. An empty value, null, or a path that leaves this folder prints the template\'s fallback image (or nothing).',
      ...((press.images ?? []).length > 0 ? ['', 'samples/ holds the images the samples name.'] : []),
      '',
      'A path that does not name a readable image stops the compile: a file that does not exist ("file not found"), a directory, a file that is not an image, or an empty or corrupt image. Typst cannot test whether a file exists, so before compiling, check that every path in your data names a readable image in this folder.',
      '',
      'Names are case-sensitive: samples/Poster.png compiles on Windows and fails on a case-sensitive file system such as Linux.',
      '',
      `Keep the assets/ folder next to ${sourceName}: the fallback images in it are read on every compile, even when every row has an image of its own.`,
   ]
}

/** The paths of the recursive fields, in field order. */
function recursivePaths(fields: readonly ResolvedField[]): string[] {
   return fields.flatMap(resolved => [...(resolved.field.recursive === true ? [resolved.path] : []), ...recursivePaths(resolved.fields ?? [])])
}

function treesSection(paths: readonly string[]): string[] {
   return [
      '## Trees',
      '',
      ...paths.map(path => {
         const array = itemPathOf(path)?.array ?? path
         return `- \`${path}\` holds more items of \`${array}\`: it repeats their shape, itself included, to any depth.`
      }),
      '',
      'Typst reads data nested up to 127 JSON levels, about 62 levels of items under one another.',
   ]
}

function colorsSection(paths: readonly string[]): string[] {
   return [
      '## Colors',
      '',
      `Color fields (${paths.join(', ')}) hold a hex color: #2f6b4f, 2f6b4f, #abc, or with opacity #2f6b4f1f. Anything else prints the template's own color.`,
   ]
}

/** The README of the folder: `sourceName` is the .typ's file name, `fontFolder` the folder of shipped fonts or
 *  null when none travel, `schemaName` the schema's file name. */
export function pressReadme(press: PressLayer, title: string, sourceName: string, fontFolder: string | null, schemaName: string): string {
   const fonts = fontFolder === null ? '' : ` --font-path ${fontFolder}`
   const resolved = resolveFields(press)
   const imagePaths = pathsOfType(resolved, 'image')
   const colorPaths = pathsOfType(resolved, 'color')
   const treePaths = recursivePaths(resolved)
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
      ...fieldRows(resolved),
      ...(imagePaths.length === 0 ? [] : ['', ...imagesSection(press, imagePaths, sourceName)]),
      ...(colorPaths.length === 0 ? [] : ['', ...colorsSection(colorPaths)]),
      ...(treePaths.length === 0 ? [] : ['', ...treesSection(treePaths)]),
   ]
   return `${lines.join('\n')}\n`
}
