import { describe, it, expect } from 'vitest'

import { resolveBlockSelection } from './resolveBlockSelection'
import type { Block, Section } from '../../types'

// Minimal block/section fixtures (only id/type/columns matter for resolution).
function block(id: string, extra: Partial<Block> = {}): Block {
   return { id, type: 'p', ...extra }
}
function section(id: string, blocks: Block[]): Section {
   return { id, title: id, collapsed: false, blocks }
}

describe('resolveBlockSelection', () => {
   it('resolves a top-level block to its section, with no container', () => {
      const sections = [section('s1', [block('a'), block('b')])]
      expect(resolveBlockSelection(sections, 'b')).toEqual({
         block: block('b'), sectionId: 's1', container: null,
      })
   })

   it('resolves a block in a container left column to its side', () => {
      const container = block('c1', { type: 'container', left: [block('l1')], right: [block('r1')] })
      const sections = [section('s1', [block('a'), container])]
      const resolved = resolveBlockSelection(sections, 'l1')
      expect(resolved?.sectionId).toBe('s1')
      expect(resolved?.block.id).toBe('l1')
      expect(resolved?.container).toEqual({ blockId: 'c1', side: 'left' })
   })

   it('resolves a block in a container right column to its side', () => {
      const container = block('c1', { type: 'container', left: [block('l1')], right: [block('r1')] })
      const sections = [section('s1', [container])]
      expect(resolveBlockSelection(sections, 'r1')?.container).toEqual({ blockId: 'c1', side: 'right' })
   })

   it('returns null when no block matches the id', () => {
      const sections = [section('s1', [block('a')])]
      expect(resolveBlockSelection(sections, 'missing')).toBeNull()
   })

   it('finds a block across multiple sections', () => {
      const sections = [section('s1', [block('a')]), section('s2', [block('b')])]
      expect(resolveBlockSelection(sections, 'b')?.sectionId).toBe('s2')
   })
})
