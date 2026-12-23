import { describe, expect, it } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { TEST_ENVELOPE } from './emitTestDocuments'
import { customStyleOf } from './model/customStyles'
import { TEXT_LOOK_FIELDS } from './model/styleFields'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { buildParagraphStylesDocument, PARAGRAPH_STYLE_CASES } from './pressGate/paragraphStylesDocument'
import { bundleFiles } from './sourceWriter'
import { styleColorHex } from './styles/accent'
import { FONT_FACES, WEIGHT_VALUES } from './styles/fontFaces'
import { resolvedBlock, resolvedBody, resolvedCustomLook } from './styles/resolve'
import type { BlockNode, TypstDocument } from './model/types'

// The paragraph styles pass test, first half: each case's export beside what the resolver says of every line in it, and
// each case's preview with every styled paragraph empty and holding one letter. The native suite
// (typst_paragraph_styles_tests.rs) compiles them and reads the pages back. Run with UPDATE_PRESS_GATE=1 to write the
// folder again after a deliberate change.

const CASES = Object.keys(PARAGRAPH_STYLE_CASES)

function textOf(node: BlockNode): string {
   return (node.richText ?? []).map(run => run.text).join('')
}

function expectedLine(document: TypstDocument, node: BlockNode) {
   const look = resolvedCustomLook(document, customStyleOf(document.styles, node.styleId)?.look ?? {})
   return {
      text: textOf(node), family: FONT_FACES[look.font.value].family, sizePt: look.sizePt.value, weight: WEIGHT_VALUES[look.weight.value], italic: look.italic.value,
      color: styleColorHex(document.styles, resolvedBlock(document, 'p', node).color.value),
   }
}

/** Every styled paragraph sits between two in Body, whose own spacing gives way to a space set beside it. */
function expectedPage(name: string) {
   const document = buildParagraphStylesDocument(name)
   const flow = document.flow as BlockNode[]
   const spaces = flow.map(node => resolvedBlock(document, 'p', node))
   return {
      name,
      lines: [...flow, document.masters[0].header![0] as BlockNode].map(node => expectedLine(document, node)),
      gaps:  flow.slice(1).map((node, index) => ({
         from: textOf(flow[index]), to: textOf(node), spacePt: node.styleId === undefined ? spaces[index].spaceBelowPt.value : spaces[index + 1].spaceAbovePt.value,
      })),
   }
}

describe('the paragraph styles pass test', () => {
   it('writes each export, what the resolver says of it, and the empty and typed previews to the golden folder', () => {
      const encoder = new TextEncoder()
      const files = new Map<string, Uint8Array>()
      for (const name of CASES) {
         files.set(`${name}.typ`, encoder.encode(typstDocumentSource(buildParagraphStylesDocument(name), TEST_ENVELOPE)))
         for (const [form, letter] of [['empty', ''], ['typed', 'x']]) {
            const bundle = emitTypstDocument(buildParagraphStylesDocument(name, () => letter), TEST_ENVELOPE, previewEmitOptions(() => null))
            for (const file of bundleFiles(bundle)) files.set(`${name}-${form}${file.path}`, encoder.encode(file.text))
         }
      }
      files.set('expected.json', encoder.encode(`${JSON.stringify(CASES.map(expectedPage), null, 1)}\n`))
      expectGolden(new URL('paragraph-styles/', GATE_FOLDER), files)
   })

   it('sets every field a custom style has in some style, and Body in one case only', () => {
      const custom = buildParagraphStylesDocument('plain').styles.custom ?? []
      for (const field of TEXT_LOOK_FIELDS) expect(custom.some(style => style.look[field] !== undefined), field).toBe(true)
      expect(CASES.map(name => resolvedBody(buildParagraphStylesDocument(name)).sizePt.source)).toEqual(['default', 'set'])
   })
})
