import { describe, it, expect } from 'vitest'

import { renameMaster, setMasterMargins, setMasterOrientation, setMasterPaper, setShowsOn } from './templateOperations'
import { buildTypstFixture } from './fixtures'
import { findNode } from './nodeIndex'

describe('Shows on', () => {
   it('moves a page item between the lists of its region, last in the new one, and drops an emptied list', () => {
      const document = buildTypstFixture()
      const toEvery = setShowsOn(document, 'folio', 'every')
      expect(toEvery.touched).toContain('folio')
      expect(toEvery.document.masters[0].items.map(item => item.id)).toEqual(['stamp', 'folio'])
      expect(toEvery.document.masters[0].following).toBeUndefined()

      const toFirst = setShowsOn(document, 'stamp', 'first')
      expect(toFirst.document.masters[0].items).toEqual([])
      expect(toFirst.document.masters[0].first?.items?.map(item => item.id)).toEqual(['stamp'])
      expect(findNode(toFirst.document, 'stamp-text')?.parent).toEqual({ kind: 'body', nodeId: 'stamp' })
   })

   it('moves a header or footer line the same way, and keeps its content', () => {
      const document = buildTypstFixture()
      const result = setShowsOn(document, 'header-grid', 'following')
      expect(result.document.masters[0].header).toEqual([])
      expect(result.document.masters[0].following?.header?.map(node => node.id)).toEqual(['header-grid'])
      expect(result.document.masters[0].following?.items?.map(item => item.id)).toEqual(['folio'])
   })

   it('changes nothing for the same pages, a flow node or a nested node', () => {
      const document = buildTypstFixture()
      expect(setShowsOn(document, 'folio', 'following').document).toBe(document)
      expect(setShowsOn(document, 'paragraph', 'first').document).toBe(document)
      expect(setShowsOn(document, 'header-text', 'first').document).toBe(document)
   })
})

describe('the settings of a page template', () => {
   it('renames it, refusing a blank name', () => {
      const document = buildTypstFixture()
      expect(renameMaster(document, 'master-main', '  Letter ').document.masters[0].name).toBe('Letter')
      expect(renameMaster(document, 'master-main', '   ').document).toBe(document)
      expect(renameMaster(document, 'master-main', 'Main').document).toBe(document)
   })

   it('sets the paper and turns the orientation, portrait stored absent', () => {
      const document = buildTypstFixture()
      expect(setMasterPaper(document, 'master-main', 'us-letter').document.masters[0].paper).toBe('us-letter')
      const landscape = setMasterOrientation(document, 'master-main', 'landscape')
      expect(landscape.document.masters[0].landscape).toBe(true)
      const portrait = setMasterOrientation(landscape.document, 'master-main', 'portrait')
      expect('landscape' in portrait.document.masters[0]).toBe(false)
      expect(setMasterOrientation(document, 'master-main', 'portrait').document).toBe(document)
   })

   it('sets margins one side at a time, refusing what no page could hold', () => {
      const document = buildTypstFixture()
      expect(setMasterMargins(document, 'master-main', { top: 29 }).document.masters[0].margins).toEqual({ top: 29, right: 20, bottom: 20, left: 20 })
      expect(setMasterMargins(document, 'master-main', { top: 20 }).document).toBe(document)
      expect(setMasterMargins(document, 'master-main', { left: -1 }).document).toBe(document)
      expect(setMasterMargins(document, 'master-main', { left: 101 }).document).toBe(document)
      expect(setMasterMargins(document, 'master-main', { left: Number.NaN }).document).toBe(document)
      expect(setMasterMargins(document, 'ghost', { left: 10 }).document).toBe(document)
   })
})
