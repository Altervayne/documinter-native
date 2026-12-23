import { describe, expect, it } from 'vitest'

import { resolveColors } from './documintStyle'
import { emitTypstDocument, previewEmitOptions, typstDocumentSource, type TypstEnvelope } from './emitDocument'
import { flowDocument, imageLeaf, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { parseTypstDocument } from './model/parse'
import { serializeTypstDocument } from './model/serialize'
import { namedStyleFields } from './model/styleFields'
import { captionFieldsDocument, captionPlacesDocument, CAPTIONED_TABLES, longTableDocument, ODD_CAPTION } from './pressGate/captionsDocument'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { bundleFiles } from './sourceWriter'
import { nodeTable } from './sourceMap'
import { regionsInStyle } from './styledRegions'
import { documentAccent } from './styles/accent'
import { FONT_FACES, WEIGHT_VALUES } from './styles/fontFaces'
import { resolvedBlock, resolvedStyle } from './styles/resolve'
import type { ClickRegion } from './compilePreview'
import type { FlowNode, TextLook, TypstDocument, TypstStyles } from './model/types'

// The captions pass test, first half: tables past two pages, captions in every container, and one document per field of
// the caption style beside what the resolver says of it. The native suite (typst_captions_tests.rs) compiles each and
// reads the pages back. Run with UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const encoder = new TextEncoder()

// #########
// # CASES #
// #########

const FULL_LOOK: TextLook = { font: 'serif', sizePt: 9, weight: 'bold', italic: true, color: 'accent', spaceAbovePt: 11, spaceBelowPt: 27 }

const LOOKS: Record<string, TextLook> = {
   font: { font: 'mono' }, size: { sizePt: 14 }, weight: { weight: 'semibold' }, italic: { italic: true }, color: { color: '#1f5f4f' },
   above: { spaceAbovePt: 15.5 }, below: { spaceBelowPt: 31.5 }, full: FULL_LOOK,
}

interface FieldCase {
   name:   string
   styles: TypstStyles
   theme?: 'dark'
}

const FIELD_CASES: FieldCase[] = (['plain', 'documint'] as const).flatMap(base => [
   { name: 'unset', styles: { base } },
   { name: 'body', styles: { base, text: { font: 'serif' as const, sizePt: 13, color: '#22303c', paragraphSpacingPt: 9, justify: true } } },
   { name: 'dark', styles: { base }, theme: 'dark' as const },
   { name: 'unnumbered', styles: { base, captionNumbers: false as const } },
   { name: 'english', styles: { base, text: { lang: 'en' } } },
   { name: 'french', styles: { base, text: { lang: 'fr' } } },
   ...Object.entries(LOOKS).map(([name, caption]) => ({ name, styles: { base, named: { caption } } })),
].map(entry => ({ ...entry, name: `${base}-${entry.name}` })))

/** What a case prints: each caption whole, in its look, and the space around it. */
function expectedPage({ name, styles, theme }: FieldCase): object {
   const colors = resolveColors(theme)
   const look = resolvedStyle({ styles }, 'caption', colors)
   const prefix = (word: string): string => (styles.captionNumbers === false ? '' : `${word}\u00a01${styles.text?.lang === 'fr' ? '\u00a0' : ''}: `)
   return {
      name,
      captions: [`${prefix('Figure')}Picturemark`, `${prefix(styles.text?.lang === 'fr' ? 'Tableau' : 'Table')}Tablemark`],
      family:   FONT_FACES[look.font.value].family,
      sizePt:   look.sizePt.value,
      weight:   WEIGHT_VALUES[look.weight.value],
      italic:   look.italic.value,
      color:    look.color.value === 'accent' ? documentAccent(styles, TEST_ENVELOPE.docAccent) : look.color.value,
      abovePt:  look.spaceAbovePt.value,
      belowPt:  look.spaceBelowPt.value,
   }
}

function envelopeOf(theme: TypstEnvelope['docTheme'] = 'light'): TypstEnvelope {
   return { ...TEST_ENVELOPE, docTheme: theme }
}

function preview(document: TypstDocument): ReturnType<typeof emitTypstDocument> {
   return emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(() => null))
}

function mainOf(node: FlowNode, styles: TypstStyles = { base: 'plain' }): string {
   return typstDocumentSource(flowDocument([node], { styles }), TEST_ENVELOPE)
}

function table(fields: object): FlowNode {
   return leaf('table', 'table', { richRows: [[[{ text: 'Cell' }]]], ...fields })
}

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

// #########
// # TESTS #
// #########

describe('the captions golden folder', () => {
   it('is the checked-in folder', () => {
      const files = new Map<string, Uint8Array>()
      for (const kind of CAPTIONED_TABLES) {
         for (const fits of [false, true]) {
            for (const caption of ['Longtable', undefined]) {
               files.set(`long-${kind}-${fits ? 'fitted' : 'shared'}${caption === undefined ? '-bare' : ''}.typ`, encoder.encode(typstDocumentSource(longTableDocument(kind, fits, caption), TEST_ENVELOPE)))
            }
         }
      }
      const places = captionPlacesDocument()
      files.set('places.typ', encoder.encode(typstDocumentSource(places, TEST_ENVELOPE)))
      const bundle = preview(places)
      for (const file of bundleFiles(bundle)) files.set(`places${file.path}`, encoder.encode(file.text))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 1)}\n`))
      for (const entry of FIELD_CASES) files.set(`${entry.name}.typ`, encoder.encode(typstDocumentSource(captionFieldsDocument(entry.styles), envelopeOf(entry.theme))))
      files.set('expected.json', encoder.encode(`${JSON.stringify(FIELD_CASES.map(expectedPage), null, 1)}\n`))
      expectGolden(new URL('captions/', GATE_FOLDER), files)
   })

   it('sets every field of the caption style in both bases', () => {
      for (const base of ['plain', 'documint'] as const) {
         for (const field of namedStyleFields('caption', base)) expect(FIELD_CASES.some(({ styles }) => styles.base === base && styles.named?.caption?.[field as keyof TextLook] !== undefined), field).toBe(true)
      }
   })
})

describe('a caption in the source', () => {
   it('changes nothing while it is absent, empty or only spaces', () => {
      const without = [mainOf(table({})), mainOf(imageLeaf('image', PIXEL))]
      for (const caption of ['', '  \n ']) expect([mainOf(table({ caption })), mainOf(imageLeaf('image', PIXEL, { caption }))]).toEqual(without)
      const styles: TypstStyles = { base: 'plain', named: { caption: LOOKS.size }, captionNumbers: false }
      expect([mainOf(table({}), styles), mainOf(imageLeaf('image', PIXEL), styles)]).toEqual(without)
   })

   it('leaves an empty image and an empty table their blank box, with no caption and no rule', () => {
      const nodes: [FlowNode, FlowNode][] = [[leaf('a', 'image', { caption: 'Mark' }), leaf('a', 'image')], [leaf('a', 'table', { caption: 'Mark' }), leaf('a', 'table')]]
      for (const [captioned, bare] of nodes) expect(mainOf(captioned)).toBe(mainOf(bare))
   })

   it('writes the text as one string, whatever it holds', () => {
      expect(mainOf(table({ caption: ` ${ODD_CAPTION} ` }))).toContain('caption: [#"Oddmark #pagebreak() *b* _i_ $x$ [a] \\"q\\" \\\\ <l> @r // end"]')
   })

   it('writes a document again when only the caption numbers or its space below change', () => {
      const document = flowDocument([table({ caption: 'Mark' })], { styles: { base: 'plain' } })
      expect(preview(document).main).not.toContain('numbering: none')
      expect(preview({ ...document, styles: { base: 'plain', captionNumbers: false } }).main).toContain('numbering: none')
      expect(preview({ ...document, styles: { base: 'plain', named: { caption: { spaceBelowPt: 21 } } } }).main).toContain('#block(width: 100%, below: 21pt)[')
      expect(preview(document).main).not.toContain('numbering: none')
   })

   it('keeps the space a block sets below over its caption style', () => {
      const styles: TypstStyles = { base: 'plain', named: { caption: { spaceBelowPt: 21 } } }
      expect(mainOf(table({ caption: 'Mark', spaceBelowPt: 4 }), styles)).toContain('below: 4pt')
      expect(mainOf(table({ caption: 'Mark', keepTogether: true }), styles)).toContain('below: 21pt')
   })
})

describe('a caption in the model', () => {
   it('round trips the style and the number switch', () => {
      const document = captionFieldsDocument({ base: 'plain', named: { caption: FULL_LOOK }, captionNumbers: false })
      const result = parseTypstDocument(serializeTypstDocument(document))
      expect(result.status === 'ok' && result.document).toEqual(document)
   })

   it('names the space below a captioned block the way it prints', () => {
      const styles: TypstStyles = { base: 'plain', named: { caption: { spaceBelowPt: 21 } } }
      const below = (own: object): object => resolvedBlock({ styles }, 'table', own).spaceBelowPt
      expect([below({ caption: 'Mark' }), below({ caption: ' ' }), below({ caption: 'Mark', spaceBelowPt: 4 })]).toEqual([
         { value: 21, source: 'body' }, { value: 13.2, source: 'body' }, { value: 4, source: 'set' },
      ])
   })
})

describe('the blocks the caption style outlines', () => {
   it('are the images and tables printing one, whole', () => {
      const document = captionPlacesDocument()
      const regions = ['wide', 'spaces', 'shared', 'empty', 'hollow', 'kept', 'gone', 'host', 'head'].map(id => ({ id, page: 0, x: 0, y: 0, width: 10, height: 10 })) as ClickRegion[]
      expect(regionsInStyle(document, 'caption', regions, false).map(region => region.id)).toEqual(['wide', 'shared', 'kept', 'gone', 'head'])
      expect(regionsInStyle(document, 'caption', regions, true).map(region => region.id)).toEqual(['head'])
   })
})
