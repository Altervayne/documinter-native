// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { measureHeightsFromContainer } from './domMeasure'
import { computeDocumentPages } from './exportLayout'
import type { Block, ListItem } from '../types'

// jsdom lays nothing out: these pin what is measured, not how tall it is.

describe('what the measuring frame reads', () => {
   it.each(['dot', 'decimal'] as const)('finds each root item of a list, nested lists left out: %s', async marker => {
      const item = (id: string, children: ListItem[] = []): ListItem => ({ id, richText: [{ text: id }], children })
      const list: Block = { id: 'list', type: 'list', listMarker: marker, items: [item('first', [item('nested')]), item('second'), item('third')] }
      const result = await computeDocumentPages({ title: 'Doc', fields: [] }, [{ id: 's', title: marker, collapsed: false, blocks: [list] }], { theme: 'light', accent: '#f97316', format: { kind: 'a4-portrait' }, fontFaceCss: '' })
      expect([...result.heights.listItemById.keys()]).toEqual(['first', 'second', 'third'])
   })

   it('pairs each block with its own element, a level-2 heading block included', async () => {
      const blocks: Block[] = [
         { id: 'heading', type: 'h2', richText: [{ text: 'Heading' }] },
         { id: 'list', type: 'list', items: [{ id: 'only', richText: [{ text: 'Item' }], children: [] }] },
      ]
      const result = await computeDocumentPages({ title: 'Doc', fields: [] }, [{ id: 's', title: 'Section', collapsed: false, blocks }], { theme: 'light', accent: '#f97316', format: { kind: 'a4-portrait' }, fontFaceCss: '' })
      expect([...result.heights.blockById.keys()]).toEqual(['heading', 'list'])
      expect([...result.heights.listItemById.keys()]).toEqual(['only'])
   })

   it('takes the space under a section, less what its last block already counts', () => {
      const container = document.createElement('div')
      container.innerHTML = '<div data-section-id="one" style="margin-bottom:56px"><p style="margin-bottom:14px">Text</p></div><div data-section-id="two" style="margin-bottom:56px"></div>'
      document.body.appendChild(container)
      expect([...measureHeightsFromContainer(container, []).gapBySection]).toEqual([['one', 42], ['two', 56]])
      container.remove()
   })

   it('runs no script of the document', () => {
      expect(document.querySelector('iframe')?.getAttribute('sandbox')).toBe('allow-same-origin')
   })
})
