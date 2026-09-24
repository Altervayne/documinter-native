import { describe, it, expect } from 'vitest'
import { parseDocumentBackup, readDocumentFile } from './documentBackupFile'
import { serializeStandaloneMint } from './filesystem/mintFile'
import { buildTypstFixture } from './typst/model/fixtures'
import { INFINITE_WIDTH_WIDE_PX, resolveInfiniteWidthPx } from './format'

// parseDocumentBackup is the pure half of the document-file round-trip (downloadMint's counterpart is
// I/O only, a save dialog); these tests pin how a stored `format` field is restored on import,
// mirroring the presentation round-trip already covered elsewhere.
describe('parseDocumentBackup, format persistence', () => {
   const baseBackup = { meta: { title: 'Doc', fields: [] }, sections: [] }

   it('normalizes an absent format to the default (infinite/normal)', () => {
      const parsed = parseDocumentBackup(JSON.stringify(baseBackup))
      expect(parsed).not.toBeNull()
      expect(parsed!.presentation.format).toEqual({ kind: 'infinite' })
   })

   it('round-trips a stored custom-width format', () => {
      const stored = { ...baseBackup, format: { kind: 'infinite', width: 'wide' } }
      const parsed = parseDocumentBackup(JSON.stringify(stored))
      expect(parsed).not.toBeNull()
      expect(parsed!.presentation.format).toEqual({ kind: 'infinite', width: 'wide' })
      expect(resolveInfiniteWidthPx(parsed!.presentation.format!.width)).toBe(INFINITE_WIDTH_WIDE_PX)
   })

   it('round-trips a custom numeric width, clamped defensively', () => {
      const stored = { ...baseBackup, format: { kind: 'infinite', width: { custom: 950 } } }
      const parsed = parseDocumentBackup(JSON.stringify(stored))
      expect(parsed!.presentation.format).toEqual({ kind: 'infinite', width: { custom: 950 } })
   })

   it('drops a malformed format down to the default rather than throwing', () => {
      const stored = { ...baseBackup, format: { kind: 'not-a-real-kind', width: 'nonsense' } }
      const parsed = parseDocumentBackup(JSON.stringify(stored))
      expect(parsed!.presentation.format).toEqual({ kind: 'infinite' })
   })

   it('tolerates a legacy backup with no format key at all (older-than-this-feature file)', () => {
      const legacyText = JSON.stringify({ meta: { title: 'Legacy', fields: [] }, sections: [], docTheme: 'dark', docAccent: '#123456' })
      const parsed = parseDocumentBackup(legacyText)
      expect(parsed).not.toBeNull()
      expect(parsed!.presentation.docTheme).toBe('dark')
      expect(parsed!.presentation.format).toEqual({ kind: 'infinite' })
   })
})

describe('parseDocumentBackup, document kind', () => {
   it('defaults a backup with no kind to documint', () => {
      const legacy = JSON.stringify({ meta: { title: 'Doc', fields: [] }, sections: [] })
      const parsed = parseDocumentBackup(legacy)
      expect(parsed).not.toBeNull()
      expect(parsed!.state.kind).toBe('documint')
   })

   it('reads a Typst file carrying its payload', () => {
      const stored = serializeStandaloneMint({ kind: 'typst', meta: { title: 'Doc', fields: [] }, typst: buildTypstFixture(), docTheme: 'light', docAccent: '#2dcea8' })
      const read = readDocumentFile(stored)
      expect(read.status).toBe('ok')
      if (read.status !== 'ok' || read.state.kind !== 'typst') throw new Error('expected a Typst document')
      expect(read.state.typst.flow.map(node => node.id)).toEqual(buildTypstFixture().flow.map(node => node.id))
   })

   it('refuses a pre-release Typst file (sections under kind typst) with its reason, never as a document', () => {
      const stored = JSON.stringify({ kind: 'typst', meta: { title: 'Doc', fields: [] }, sections: [] })
      expect(parseDocumentBackup(stored)).toBeNull()
      expect(readDocumentFile(stored)).toEqual({ status: 'refused', reason: 'typst-prerelease' })
   })
})

// keepTogether is JSON-only layout chrome: the full-fidelity backup carries it (unlike .mint / .md), and
// an untouched block never grows the field. These pin that the parse preserves the flag by position, so a
// re-import restores it, while a block without it stays clean.
describe('parseDocumentBackup, keepTogether persistence', () => {
   it('round-trips a block keepTogether flag and leaves an unflagged block clean', () => {
      const stored = {
         meta: { title: 'Doc', fields: [] },
         sections: [{
            id: 's1', title: 'S', collapsed: false, blocks: [
               { id: 'b1', type: 'p', richText: [{ text: 'held' }], keepTogether: true },
               { id: 'b2', type: 'p', richText: [{ text: 'free' }] },
            ],
         }],
      }
      const parsed = parseDocumentBackup(JSON.stringify(stored))
      expect(parsed).not.toBeNull()
      const state = parsed!.state
      if (state.kind !== 'documint') throw new Error('expected a Documint document')
      const blocks = state.sections[0].blocks
      expect(blocks[0].keepTogether).toBe(true)
      expect(blocks[1].keepTogether).toBeUndefined()
   })
})
