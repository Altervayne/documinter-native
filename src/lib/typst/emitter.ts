/*
 * The Documinter-to-Typst emitter for a sections document: a preamble, the styled title and its fields, then each
 * section as a level-1 heading followed by its blocks, all written through one SourceWriter so the source comes
 * with its source map. Pure and deterministic. The preview and the PDF compile the project layout (equations in
 * side files, rasters named by asset path) and differ only by the quarantine stand-ins the preview passes; the
 * .typ export is the standalone layout of the same document. No DOM, no framework.
 */

// -- Type Imports --
import type { DocMeta, MetaField, Section } from '../../types'
import type { DocFormat } from '../format'

// -- Utils Imports --
import { collectTableSources } from '../graphTableData'
import { SourceWriter, type WrittenSource } from './sourceWriter'
import { DEFAULT_ACCENT, documintPreamble, resolveColors, typstRgb } from './documintStyle'
import {
   writeBlockNode, type BlockEmitContext, type QuarantinedBlock, type TypstAssetMode, type TypstSourceLayout,
} from './emitBlock'

export type { QuarantinedBlock, QuarantineErrorPanel, TypstAssetMode, TypstSourceLayout } from './emitBlock'

// ###########
// # OPTIONS #
// ###########

/** Presentation inputs for the emitter, all optional. */
export interface TypstEmitOptions {
   format?:    DocFormat
   docTheme?:  'light' | 'dark'
   docAccent?: string
   /** The accent bar across the top of every page, the Documint document identity. Default true. */
   topAccentLine?: boolean
   /** 'standalone' (the default) writes one self-contained source; 'project' puts each Typst equation in its own
    *  side file. */
   layout?: TypstSourceLayout
   /** Blocks held out of the flow because they fail to compile, keyed by block id, each emitted as its stand-in. */
   quarantine?: ReadonlyMap<string, QuarantinedBlock>
   /** How a plain raster carries its bytes: 'inline' (the default) embeds them; 'table' names the path
    *  `assetPathFor` gives it, for a compiler that holds the bytes. */
   assetMode?: TypstAssetMode
   /** Read in 'table' mode: the path the compiler holds an image data URL under, or null to embed it inline. */
   assetPathFor?: (dataUrl: string) => string | null
}

/** The options of a compiled source (the preview and the PDF): the project layout and the asset table. Both
 *  compile paths build their options here, so their sources only differ by the stand-ins in `quarantine`. */
export function projectEmitOptions(
   options:      TypstEmitOptions | undefined,
   assetPathFor: (dataUrl: string) => string | null,
   quarantine?:  ReadonlyMap<string, QuarantinedBlock>,
): TypstEmitOptions {
   return { ...options, layout: 'project', assetMode: 'table', assetPathFor, quarantine }
}

// ###########
// # HELPERS #
// ###########

/** A meta field as a colored line: an optional bold `label:` prefix (dropped when showLabel is false or the label
 *  is blank), then the value. 'accent' uses the preamble's accent binding, a hex its own rgb, anything else gray. */
function writeMetaField(writer: SourceWriter, field: MetaField): void {
   const fill = field.color === 'accent' ? 'accent' : field.color?.startsWith('#') ? typstRgb(field.color) : 'gray'
   writer.syntax(`#text(fill: ${fill})[`)
   if (field.showLabel !== false && field.label.trim() !== '') {
      writer.syntax('#strong[')
      writer.text(`${field.label}:`)
      writer.syntax('] ')
   }
   writer.text(field.value)
   writer.syntax(']')
}

// ##############
// # PUBLIC API #
// ##############

/** The document as Typst source plus its side files and source map. Untitled sections still count, as in the
 *  HTML export, so the next titled section keeps its number. */
export function emitTypstDocument(meta: DocMeta, sections: Section[], options?: TypstEmitOptions): WrittenSource {
   const colors = resolveColors(options?.docTheme)
   const context: BlockEmitContext = {
      colors,
      docTheme:     options?.docTheme,
      tables:       collectTableSources(sections.flatMap(section => section.blocks)),
      layout:       options?.layout ?? 'standalone',
      assetMode:    options?.assetMode,
      assetPathFor: options?.assetPathFor,
      quarantine:   options?.quarantine,
   }
   const writer = new SourceWriter()

   writer.owned('template', preamble => {
      preamble.syntax(documintPreamble({
         title:         meta.title,
         format:        options?.format,
         colors,
         accent:        options?.docAccent ?? DEFAULT_ACCENT,
         topAccentLine: options?.topAccentLine !== false,
      }).join('\n'))
      preamble.syntax('\n')
   })

   let parts = 0
   const separate = (): void => {
      writer.syntax(parts === 0 ? '\n' : '\n\n')
      parts += 1
   }
   const aboveFields = meta.fields.filter(field => field.position === 'above')
   const belowFields = meta.fields.filter(field => field.position !== 'above')

   writer.owned('document', part => {
      for (const field of aboveFields) {
         separate()
         writeMetaField(part, field)
      }
      if (meta.title.trim() !== '') {
         separate()
         part.syntax(`#block(below: 0.6em)[#text(size: 1.9em, weight: 700, fill: ${typstRgb(colors.heading)}, tracking: -0.02em)[`)
         part.text(meta.title)
         part.syntax(']]')
      }
      for (const field of belowFields) {
         separate()
         writeMetaField(part, field)
      }
   })

   for (const section of sections) {
      writer.owned('document', part => {
         separate()
         if (section.title.trim() === '') {
            part.syntax('#counter(heading).step()')
         } else {
            part.syntax('= ')
            part.text(section.title)
         }
      })
      for (const block of section.blocks) {
         if (writeBlockNode(writer, block, context, parts === 0 ? '\n' : '\n\n')) parts += 1
      }
   }

   writer.syntax('\n')
   return writer.finish()
}

/** The document as one self-contained Typst source, the .typ export. */
export function documentToTypst(meta: DocMeta, sections: Section[], options?: TypstEmitOptions): string {
   return emitTypstDocument(meta, sections, { ...options, layout: 'standalone' }).main
}
