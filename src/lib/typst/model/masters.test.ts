import { describe, it, expect } from 'vitest'
import { cloneTypstWithFreshIds } from './clone'
import { buildTypstFixture, sequentialIds } from './fixtures'
import { addMaster, removeMaster, updateMaster } from './masters'
import { findNode, walkDocument } from './nodeIndex'
import type { PageMaster, TypstDocument } from './types'

function blankMaster(id: string): PageMaster {
   return { id, name: 'Blank', paper: 'a5', margins: { top: 10, right: 10, bottom: 10, left: 10 }, items: [] }
}

function allIds(document: TypstDocument): string[] {
   const ids = document.masters.map(master => master.id)
   walkDocument(document, location => ids.push(location.node.id), location => ids.push(location.cell.id))
   return ids
}

describe('addMaster', () => {
   it('adds a master at the end or at an index', () => {
      const document = buildTypstFixture()
      expect(addMaster(document, blankMaster('blank')).document.masters.map(master => master.id)).toEqual(['master-main', 'master-wide', 'blank'])
      const first = addMaster(document, blankMaster('blank'), 0)
      expect(first.touched).toEqual(['blank'])
      expect(first.document.masters[0].id).toBe('blank')
   })

   it('refuses a reused id, misplaced content and a bad index', () => {
      const document = buildTypstFixture()
      expect(addMaster(document, blankMaster('master-main')).document).toBe(document)
      expect(addMaster(document, blankMaster('paragraph')).document).toBe(document)
      expect(addMaster(document, { ...blankMaster('blank'), header: [{ kind: 'block', id: 'raw', type: 'p' }] }).document).toBe(document)
      expect(addMaster(document, { ...blankMaster('blank'), header: [{ kind: 'break', id: 'b', break: 'page' }] }).document).toBe(document)
      expect(addMaster(document, blankMaster('blank'), 5).document).toBe(document)
   })
})

describe('updateMaster', () => {
   it('patches geometry and returns the same document for a no-op', () => {
      const document = buildTypstFixture()
      const result = updateMaster(document, 'master-main', { paper: 'us-letter', margins: { top: 1, right: 2, bottom: 3, left: 4 } })
      expect(result.touched).toEqual(['master-main'])
      expect(result.document.masters[0]).toMatchObject({ paper: 'us-letter', margins: { top: 1, right: 2, bottom: 3, left: 4 } })
      expect(result.document.masters[1]).toBe(document.masters[1])
      expect(updateMaster(document, 'master-main', { paper: 'a4' }).document).toBe(document)
      expect(updateMaster(document, 'nope', { paper: 'a5' }).document).toBe(document)
   })

   it('checks replaced regions: ids of the old content may be reused, placement rules hold', () => {
      const document = buildTypstFixture()
      const replaced = updateMaster(document, 'master-main', { footer: [{ kind: 'pageNumber', id: 'footer-text', style: 'dashes' }] })
      expect(findNode(replaced.document, 'footer-text')?.node.kind).toBe('pageNumber')
      expect(updateMaster(document, 'master-main', { items: [{ kind: 'block', id: 'x', type: 'p' }] as never }).document).toBe(document)
      expect(updateMaster(document, 'master-main', { footer: [{ kind: 'block', id: 'paragraph', type: 'p' }] }).document).toBe(document)
   })
})

describe('removeMaster', () => {
   it('removes a master and clears the breaks that switched to it', () => {
      const document = buildTypstFixture()
      const result = removeMaster(document, 'master-wide')
      expect(result.touched).toEqual(['master-wide', 'break'])
      expect(result.document.masters.map(master => master.id)).toEqual(['master-main'])
      const pageBreak = findNode(result.document, 'break')?.node
      expect(pageBreak).toEqual({ kind: 'break', id: 'break', break: 'page' })
   })

   it('never removes the last master', () => {
      const single = removeMaster(buildTypstFixture(), 'master-wide').document
      expect(removeMaster(single, 'master-main').document).toBe(single)
      expect(removeMaster(single, 'nope').document).toBe(single)
   })
})

describe('cloneTypstWithFreshIds', () => {
   it('re-ids everything and remaps break master references', () => {
      const document = buildTypstFixture()
      const copy = cloneTypstWithFreshIds(document, sequentialIds('fresh'))
      const ids = allIds(copy)
      expect(ids.every(id => id.startsWith('fresh-'))).toBe(true)
      expect(new Set(ids).size).toBe(ids.length)
      const pageBreak = copy.flow.find(node => node.kind === 'break')
      expect(pageBreak?.kind === 'break' && pageBreak.master).toBe(copy.masters[1].id)
      expect(copy.assets).toBe(document.assets)
      expect(allIds(document)).toContain('master-main')
   })
})
