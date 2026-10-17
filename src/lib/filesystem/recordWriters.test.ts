import { describe, expect, it } from 'vitest'

import backendSource from './filesystemBackend.ts?raw'
import indexSource from './documentIndex.ts?raw'

// The Press fact (like the section titles and the preview) is derived at one seam, buildDocumentRecord. A record
// writer that skipped it would store a record with no fact, so the index may only be handed a record built there
// (or one already read from the index and held back unchanged).

describe('every index record writer goes through buildDocumentRecord', () => {
   it('hands upsertDocument only a built record, a held index record, or a collected built one', () => {
      const calls = [...backendSource.matchAll(/index\.upsertDocument\(\s*([A-Za-z.]+)/g)].map(match => match[1])
      expect(calls.length).toBeGreaterThan(0)
      const allowed = new Set(['buildDocumentRecord', 'record', 'item.record'])
      expect(calls.filter(call => !allowed.has(call))).toEqual([])
   })

   it('has a build for every upsert site (the held-back rows are pushed into a list another site builds)', () => {
      const built   = (backendSource.match(/buildDocumentRecord\(/g) ?? []).length
      const upserts = (backendSource.match(/index\.upsertDocument\(/g) ?? []).length
      expect(built).toBeGreaterThanOrEqual(upserts)
   })

   it('never writes a record literal outside buildDocumentRecord', () => {
      for (const source of [backendSource, indexSource]) {
         expect(source).not.toMatch(/sectionTitles\s*:/)
         expect(source).not.toMatch(/previewSections\s*:/)
      }
   })
})
