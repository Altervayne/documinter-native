import { describe, expect, it } from 'vitest'

import { blockOfType, fixtureSections } from './fixtures'
import { planCut, withoutBlock } from './cut'
import { blocksPlainText } from './plainText'

// Cut copies what it removes, and the removal runs against the sections of its own moment.

describe('planCut', () => {
   it('carries the payload of the block and removes exactly that block', () => {
      const sections = fixtureSections()
      const plan = planCut(sections, 'code-1')
      expect(plan?.payload.blocks.map(block => block.id)).toEqual(['code-1'])
      const after = plan?.remove(sections)
      expect(after?.[0].blocks.some(block => block.id === 'code-1')).toBe(false)
      expect(after?.[0].blocks.length).toBe(sections[0].blocks.length - 1)
   })

   it('cuts a block out of a container column', () => {
      const sections = fixtureSections()
      const after = planCut(sections, 'inner-left')?.remove(sections)
      const container = after?.[0].blocks.find(block => block.id === 'container-1')
      expect(container?.left).toEqual([])
      expect(container?.right?.map(block => block.id)).toEqual(['inner-right'])
   })

   it('is null for an unknown block', () => {
      expect(planCut(fixtureSections(), 'missing')).toBeNull()
   })

   it('removes nothing when the block is gone by the time the write resolves', () => {
      const plan = planCut(fixtureSections(), 'code-1')
      const later = withoutBlock(fixtureSections(), 'code-1')
      expect(plan?.remove(later)).toBe(later)
   })
})

describe('blocksPlainText', () => {
   it('writes a block as its Markdown', () => {
      expect(blocksPlainText([blockOfType('h3')])).toBe('### Heading {#heading}')
      expect(blocksPlainText([blockOfType('code')])).toBe('```typescript\nconst answer = 42\n```')
      expect(blocksPlainText([blockOfType('table')])).toContain('| Name | Value |')
   })

   it('gives an image its caption and a diagram nothing, never the picture data', () => {
      expect(blocksPlainText([blockOfType('image')])).toBe('A pixel')
      expect(blocksPlainText([{ id: 'i', type: 'image', src: 'data:image/png;base64,AAAA' }])).toBe('')
      expect(blocksPlainText([blockOfType('diagram')])).toBe('')
   })
})
