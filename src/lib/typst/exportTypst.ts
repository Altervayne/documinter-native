/*
 * The Typst export seam: serialize the document as one self-contained source (equations and images inline),
 * then save it as a .typ file through the platform transfer layer. Mirrors exportMarkdownFile; the emitter does
 * the real work.
 */

import type { DocMeta, Section } from '../../types'
import { slugify } from '../text'
import { saveTextFile } from '../platform/fileTransfer'
import { documentToTypst, type TypstEmitOptions } from './emitter'

/** Save the document as a .typ file, named from the title via slugify. Content-only, like the Markdown
 *  export: docTheme / docAccent / format shape the preamble but no binder identity is written. */
export async function exportTypstFile(meta: DocMeta, sections: Section[], options?: TypstEmitOptions): Promise<void> {
   await saveTextFile({
      suggestedName: `${slugify(meta.title) || 'document'}.typ`,
      contents:      documentToTypst(meta, sections, options),
      filters:       [{ name: 'Typst source', extensions: ['typ'] }],
   })
}
