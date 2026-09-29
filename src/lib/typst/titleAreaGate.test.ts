import { describe, it, expect } from 'vitest'

import { typstDocumentSource } from './emitDocument'
import { assetKeyLookup, prepareAssetKeys } from './model/assetKeys'
import { solidPngDataUrl } from './model/fixtures'
import { collectPromotionImageSources, keepSourceIds, promoteToTypst, type DocumintSource } from './model/promote'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import type { Header } from '../presentation'
import type { MetaField } from '../../types'

// The title area pass test, first half: Documint documents whose page header holds a logo above the title (left,
// center, right, too wide for the page), a logo beside it (on the left aligned left, center and right, on the
// right, too wide for its half of the row), and 1, 3 and 8 meta fields above and below the title, each promoted
// and written as a standalone .typ to a checked-in folder the native suite (typst_title_area_tests.rs) compiles:
// no warning, every logo and every glyph inside the text area, the logo where the header places it, and the
// fields of a side on one row that wraps between fields. Run with UPDATE_PRESS_GATE=1 to write the folder again
// after a deliberate change.

const TITLE_AREA_FOLDER = new URL('title-area/', GATE_FOLDER)

const encoder = new TextEncoder()

const TITLE = 'Quarterly report'

const LONG_VALUES = [
   'Finance and accounting', 'Confidential, internal distribution only', 'Claire Vasseur-Delacroix', 'Jean-Baptiste Lefebvre',
   '2026-09-24', 'Version 3.2.1 release candidate', 'Approved with remarks', 'DOC-2026-FIN-00042',
]

// ###########
// # SOURCES #
// ###########

function fields(count: number, position: MetaField['position'], long: boolean): MetaField[] {
   return Array.from({ length: count }, (_unused, index): MetaField => ({
      id:       `${position}-${index + 1}`,
      label:    `${position === 'above' ? 'Top' : 'Bottom'} ${index + 1}`,
      value:    long ? LONG_VALUES[index % LONG_VALUES.length] : `Value ${index + 1}`,
      position,
      ...(index === 0 ? { color: 'accent' } : {}),
   }))
}

function source(header: Header | undefined, metaFields: MetaField[]): DocumintSource {
   return {
      meta:      { title: TITLE, fields: metaFields },
      sections:  [{ id: 'overview', title: 'Overview', collapsed: false, blocks: [{ id: 'intro', type: 'p', richText: [{ text: 'The first paragraph of the document.' }] }] }],
      docTheme:  'light',
      docAccent: '#0f766e',
      format:    { kind: 'a4-portrait', margins: { top: 20, right: 20, bottom: 20, left: 20 } },
      ...(header === undefined ? {} : { presentation: { header } }),
   }
}

async function cases(): Promise<Map<string, DocumintSource>> {
   const logo = await solidPngDataUrl(300, 90)
   const wide = await solidPngDataUrl(1600, 100)
   const header = (overrides: Partial<Header>): Header => ({ src: logo, placement: 'above', align: 'left', maxHeight: 64, logoSide: 'left', ...overrides })
   const oneBelow = fields(1, 'below', false)
   return new Map([
      ['above-left',          source(header({ align: 'left' }), oneBelow)],
      ['above-center',        source(header({ align: 'center' }), oneBelow)],
      ['above-right',         source(header({ align: 'right' }), oneBelow)],
      ['above-wide',          source(header({ src: wide, align: 'center', maxHeight: 240 }), oneBelow)],
      ['beside-left',         source(header({ placement: 'beside', align: 'left' }), oneBelow)],
      ['beside-center',       source(header({ placement: 'beside', align: 'center' }), oneBelow)],
      ['beside-right-align',  source(header({ placement: 'beside', align: 'right' }), oneBelow)],
      ['beside-right',        source(header({ placement: 'beside', logoSide: 'right' }), oneBelow)],
      ['beside-wide',         source(header({ src: wide, placement: 'beside', logoSide: 'right', maxHeight: 240 }), oneBelow)],
      ['fields-1',            source(undefined, [...fields(1, 'above', false), ...fields(1, 'below', false)])],
      ['fields-3',            source(undefined, [...fields(3, 'above', false), ...fields(3, 'below', false)])],
      ['fields-8',            source(header({ placement: 'beside', logoSide: 'right' }), [...fields(8, 'above', true), ...fields(8, 'below', true)])],
   ])
}

async function standalone(documint: DocumintSource): Promise<string> {
   const keys = await prepareAssetKeys(collectPromotionImageSources(documint))
   const { document } = promoteToTypst(documint, { idFor: keepSourceIds(), assetKeyFor: assetKeyLookup(keys), defaultMasterName: 'Page' })
   return typstDocumentSource(document, { title: TITLE, docTheme: documint.docTheme, docAccent: documint.docAccent })
}

// #########
// # TESTS #
// #########

describe('the title area pass test', () => {
   it('writes every promoted title area to the checked-in golden folder', async () => {
      const files = new Map<string, Uint8Array>()
      for (const [name, documint] of await cases()) files.set(`${name}.typ`, encoder.encode(await standalone(documint)))
      expectGolden(TITLE_AREA_FOLDER, files)
   })

   it('keeps the logo out of the page header band', async () => {
      for (const [name, documint] of await cases()) {
         if (documint.presentation?.header === undefined) continue
         const main = await standalone(documint)
         expect(main.indexOf('#image('), name).toBeGreaterThan(main.indexOf('#set page('))
         expect(main.slice(0, main.indexOf('#image(')), name).not.toContain('header: [')
      }
   })
})
