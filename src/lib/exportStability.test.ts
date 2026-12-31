import { describe, expect, it } from 'vitest'

import { generateExportHTML } from './export'

import type { Block, DocMeta, Section } from '../types'

// The HTML export carries its own colors, resolved from the export theme: the app's theme tokens never reach
// it. These fingerprints pin the whole export of one sample document, so a change to the app palette that
// leaks into an export fails here.

const META: DocMeta = { title: 'Export sample', fields: [] }

const BLOCKS: Block[] = [
   { id: 'heading', type: 'h3', richText: [{ text: 'A heading' }] },
   { id: 'paragraph', type: 'p', richText: [{ text: 'Plain, ' }, { text: 'bold', bold: true }, { text: ' and a link', link: 'https://example.com' }] },
   { id: 'callout', type: 'callout', style: 'info', richText: [{ text: 'A callout' }] },
   { id: 'warning', type: 'callout', style: 'warning', richText: [{ text: 'A warning' }] },
   { id: 'code', type: 'code', code: 'const answer = 42', lang: 'ts' },
   {
      id: 'list', type: 'list',
      items: [
         { id: 'first', richText: [{ text: 'First' }], children: [] },
         { id: 'second', richText: [{ text: 'Second' }], children: [] },
      ],
   },
   {
      id: 'checklist', type: 'checklist',
      items: [
         { id: 'done', richText: [{ text: 'Done' }], children: [], checked: true },
         { id: 'open', richText: [{ text: 'Open' }], children: [], checked: false },
      ],
   },
   {
      id: 'table', type: 'table',
      richHeaders: [[{ text: 'Name' }], [{ text: 'Value' }]],
      richRows:    [[[{ text: 'Width' }], [{ text: '12' }]], [[{ text: 'Height' }], [{ text: '30' }]]],
   },
   {
      id: 'graph', type: 'graph',
      graph: {
         type: 'bar',
         data: { labels: ['A', 'B', 'C'], series: [{ name: 'Series 1', values: [4, 7, 5] }] },
         options: { legend: true },
      },
   },
   {
      id: 'diagram', type: 'diagram',
      diagram: {
         nodes: [
            { id: 'start', x: 40, y: 40, width: 120, height: 56, shape: 'rounded', label: 'Start' },
            { id: 'end', x: 40, y: 180, width: 120, height: 56, shape: 'rounded', label: 'End' },
         ],
         edges: [{ id: 'edge', from: 'start', to: 'end' }],
         options: {},
      },
   },
   { id: 'rule', type: 'hr' },
]

const SECTIONS: Section[] = [{ id: 'section', title: 'Section', collapsed: false, blocks: BLOCKS }]

async function fingerprint(html: string): Promise<string> {
   const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(html))
   return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

describe('HTML export stability', () => {
   it('never reads the app theme tokens', () => {
      for (const theme of ['light', 'dark'] as const) {
         const html = generateExportHTML(META, SECTIONS, { theme, accent: '#2dcea8' })
         expect(html).not.toContain('var(--color-')
         expect(html).not.toContain('var(--tok-')
      }
   })

   it('exports the sample document unchanged in light', async () => {
      expect(await fingerprint(generateExportHTML(META, SECTIONS, { theme: 'light', accent: '#2dcea8' }))).toBe('b97cc3c06a7c468f321779b7aebfec6be4668f6af6cc83933323729de0b7cbfa')
   })

   it('exports the sample document unchanged in dark', async () => {
      expect(await fingerprint(generateExportHTML(META, SECTIONS, { theme: 'dark', accent: '#2dcea8' }))).toBe('29bdf2d83a749eb41c3d484b4ddcc1b33c26507407bd0672cb02ef8040426922')
   })

   it('exports the paged sample document unchanged', async () => {
      const html = generateExportHTML(META, SECTIONS, { theme: 'light', accent: '#0a855f', format: { kind: 'a4-portrait' } })
      expect(await fingerprint(html)).toBe('21655c08b4102bb93ad2ee63b1f27b97375a7829044eb9f0f38ca79e6881f4c5')
   })

   it('places the font block in the head before the export styles', async () => {
      const html = generateExportHTML(META, SECTIONS, { theme: 'light', accent: '#2dcea8', fontFaceCss: '@font-face { font-family: Stub; }' })
      expect(html).toContain('<style>@font-face { font-family: Stub; }</style>\n      <style>')
      expect(html).not.toContain('fonts.googleapis.com')
      expect(await fingerprint(html)).toBe('a86c818690804863e5b96ad46c3828cbbc24cddcaad34331759b4454479fd8d0')
   })
})
