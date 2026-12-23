/*
 * The comment every exported .typ opens with: the fonts the document is set in, how to compile it, and for a
 * document filled from data, where its data comes from. Stock Typst
 * ships neither bundled text face, so without them it sets the document in Libertinus Serif with an "unknown font
 * family" warning. The Folder carries the fonts beside the source; a single .typ cannot, so its comment names
 * them for the reader to install or point at.
 */

// -- Utils Imports --
import { slugify } from '../text'
import { MONO_FONT } from './documintStyle'
import { customStyleUses } from './model/customStyles'
import { FONT_FACES } from './styles/fontFaces'

// -- Type Imports --
import type { TypstDocument } from './model/types'
import type { PressDataForm } from './pressEmit'

// Typst's own default math face, which the stock compiler embeds.
const MATH_FONT = 'New Computer Modern Math'

/** The families the document's styles set its text in, Body's first; a custom style's only when a paragraph is in it. */
function textFamilies(document: TypstDocument): string[] {
   const { styles } = document
   const custom = (styles.custom ?? []).filter(style => style.look.font !== undefined && customStyleUses(document, style.id) > 0)
   const fonts = [styles.text?.font ?? 'sans', ...Object.values(styles.named ?? {}).flatMap(look => look.font ?? []), ...custom.flatMap(style => style.look.font ?? [])]
   return [...new Set(fonts)].map(font => FONT_FACES[font].family)
}

/** What an export says of a text font that the stock compiler holds itself, so no file of it travels: the serif.
 *  Null for a document without it. */
export function compilerFontNote(document: TypstDocument): string | null {
   const { family } = FONT_FACES.serif
   return textFamilies(document).includes(family) ? `${family} needs no file: the official Typst compiler includes it.` : null
}

/** The file stem of every export of a document titled `title`. */
export function typstExportSlug(title: string): string {
   return slugify(title) || 'document'
}

/** The opening comment of the exported `<fileStem>.typ`, blank line included. `fontFolder` is the folder shipped
 *  beside it holding the fonts, or null for a source that travels without them. A document filled from data
 *  also says where its data comes from: `data.json` and the contract files beside it ('file'), the sample
 *  written inside it ('embedded'), or only the file `--input data=` names ('input'). */
export function typstExportHeader(document: TypstDocument, fileStem: string, fontFolder: string | null, data: PressDataForm = 'embedded'): string {
   const fonts = `// Fonts: ${textFamilies(document).join(', ')} (text), ${MONO_FONT} (code), ${MATH_FONT} (equations).`
   const compile = fontFolder === null
      ? `// Not included: install them, or compile with typst compile --font-path <their folder> ${fileStem}.typ`
      : `// In ${fontFolder}/ with their licences. Compile with typst compile --font-path ${fontFolder} ${fileStem}.typ`
   const note = compilerFontNote(document)
   const fontLines = note === null ? `${fonts}\n${compile}` : `${fonts}\n${compile}\n// ${note}`
   if (document.press === undefined) return `${fontLines}\n\n`
   const dataLines = data === 'file'
      ? [
         `// Data: data.json beside this file, or another with typst compile --input data=<file.json> ${fileStem}.typ`,
         '// The data is described in data.schema.json and README.md; samples/ holds example files.',
      ]
      : data === 'input'
         ? [`// Data: none written here. Compile with typst compile --input data=<file.json> ${fileStem}.typ`]
         : [`// Data: the sample written below, or a file with typst compile --input data=<file.json> ${fileStem}.typ`]
   return `${fontLines}\n${dataLines.join('\n')}\n\n`
}
