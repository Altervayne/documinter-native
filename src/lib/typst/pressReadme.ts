/*
 * The README.md of the Folder export of a document filled from data: what a developer who only receives the
 * folder needs to run it. The document title, the two compile commands (with the sample data, with their own),
 * the data conventions, a table of the fields, then for a document with Image fields how to feed them (paths, files
 * on disk, images held in memory, data URIs, what goes wrong), for one with Color fields the forms a color takes, and
 * for one with recursive fields (a tree) how deep the data may go. Plain Markdown in English, the developer's language
 * of code, and it names nothing but the document, Typst and the hosts that compile it.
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

/** `fonts` is the font option of a compile command, empty when no fonts travel. */
function imagesSection(press: PressLayer, paths: readonly string[], sourceName: string, fonts: string): string[] {
   const key = lastKey(paths[0])
   const example = press.images?.[0]?.path ?? `samples/${key}.png`
   return [
      '## Feeding images',
      '',
      `Image fields (${paths.join(', ')}) each hold one string: the path of an image file, or the image itself as a data URI. An empty value or null prints the template's fallback image (or nothing).`,
      '',
      '### Paths',
      '',
      `A path is relative to this folder (the folder of ${sourceName}), never to the JSON file you pass:`,
      '',
      `    ${JSON.stringify(key)}: ${JSON.stringify(example)}`,
      '',
      'Separate folders with /. A path may not start with / or a drive (C:), step out with .., hold a backslash or any of < > : " | ? *, or use a name Windows reserves (con, nul, com1 and the like). Names are case-sensitive: samples/Poster.png compiles on Windows and fails on a case-sensitive file system such as Linux. PNG, JPEG, GIF, WebP and SVG.',
      ...((press.images ?? []).length > 0 ? ['', 'samples/ holds the images the samples name.'] : []),
      '',
      '### Files on disk',
      '',
      `Keep the images under this folder, or copy them in before compiling: no path may leave the folder of ${sourceName}.`,
      '',
      '### Images in memory',
      '',
      'A path names a file of the compile, which need not be on a disk: a host holding the bytes in memory serves them under the path the data names. The sketches below show where; they have not been run against this folder.',
      '',
      'Rust, with the typst crates: answer the path in the file() of your World.',
      '',
      '    fn file(&self, id: FileId) -> FileResult<Bytes> {',
      `        // ${JSON.stringify(example)}, as the data writes it`,
      '        if let Some(bytes) = self.images.get(id.vpath().get_without_slash()) {',
      '            return Ok(bytes.clone());',
      '        }',
      '        self.read_from_disk(id)',
      '    }',
      '',
      'typst.ts: map the bytes (a Uint8Array) to the path, with a leading slash, before compiling.',
      '',
      `    await $typst.mapShadow('/${example}', bytes);`,
      '',
      'A server running the typst command line: copy this folder for each job, write the job\'s images and data into the copy, and compile there.',
      '',
      '    cp -r path/to/this/folder /tmp/job-42',
      `    cp photo.png /tmp/job-42/${example}`,
      '    cp job.json /tmp/job-42/',
      `    cd /tmp/job-42 && typst compile${fonts} --input data=job.json ${sourceName}`,
      '',
      '### Data URIs',
      '',
      'A value may carry the image itself instead of a path:',
      '',
      `    ${JSON.stringify(key)}: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA..."`,
      '',
      'The form is exact: data:image/, then png, jpeg, gif, webp or svg+xml in lower case, then ;base64, then standard base64 (A-Z, a-z, 0-9, + and /, = as padding) with no space or line break. Base64 without the data:image/ prefix is read as a path. The type must match the bytes: a PNG sent as image/jpeg prints nothing. Base64 makes the JSON a third larger than the image file.',
      '',
      '### When it goes wrong',
      '',
      '- The fallback image (or nothing) prints for an empty value, null, a value that is not a string, a path that breaks the rules above, a data URI of another type (image/jpg, image/bmp), or a data: value that is not an image.',
      '- A path that does not name a readable image stops the compile: a file that does not exist ("file not found"), a directory, a file that is not an image, or an empty or corrupt image. Typst cannot test whether a file exists.',
      '- A data URI whose base64 is corrupt, or whose type does not match its bytes, prints an empty space, and the compile succeeds.',
      '',
      'Before compiling, check that every path in your data names a readable image in this folder; when an empty space is not acceptable, also decode each data URI and check its type.',
      '',
      '### The assets/ folder',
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
 *  null when none travel, `schemaName` the schema's file name, `fontNote` what to say of a font the compiler holds. */
export function pressReadme(press: PressLayer, title: string, sourceName: string, fontFolder: string | null, schemaName: string, fontNote: string | null = null): string {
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
      ...(fontNote === null ? [] : [fontNote, '']),
      ...CONVENTIONS,
      '',
      `The data is described in ${schemaName} (JSON Schema); samples/ holds example files.`,
      '',
      '## Fields',
      '',
      '| Path | Type | Format | Required | Note |',
      '|---|---|---|---|---|',
      ...fieldRows(resolved),
      ...(imagePaths.length === 0 ? [] : ['', ...imagesSection(press, imagePaths, sourceName, fonts)]),
      ...(colorPaths.length === 0 ? [] : ['', ...colorsSection(colorPaths)]),
      ...(treePaths.length === 0 ? [] : ['', ...treesSection(treePaths)]),
   ]
   return `${lines.join('\n')}\n`
}
